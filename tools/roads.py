"""Compile the NVDB loop, Kartverket trails and connecting ways after the base GIS export."""
import json
from collections import defaultdict

import geopandas as gpd
import numpy as np
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy.ndimage import gaussian_filter1d
import shapely

from nvdb import WORLD, centreline, local, objects, on_route
from trails import missing, trails

# Road.bin surface codes, then centre paint (low bits) and edge paint (high bits).
ASPHALT = {'Mykasfalt': 1, 'Asfaltgrusbetong': 2, 'Asfaltbetong': 3}
CENTRE = {'1002-V': 1, '1000-F': 2, '1006.1-VF': 3, '1006.1-FV': 4, '1002-T': 5}
EDGE = {'1012.1': 8, '1012.2': 16}


def geometry(segment):
    line = shapely.force_2d(shapely.from_wkt(segment['geometri']['wkt']))
    return shapely.transform(line, local, interleaved=False)


def layers(kind):
    for row in objects(kind):
        tags = {e['navn']: e.get('verdi') for e in row['egenskaper']}
        for segment in row['vegsegmenter']:
            yield segment, tags


def stations(line):
    # Keep Garmin distance, altitude and timing. Project its control points onto
    # the connected NVDB loop and smooth only along-road GPS jitter. Interpolate
    # the offset periodically so the start/finish has no speed discontinuity.
    text = (WORLD/'track.js').read_text().split('export const track = ')[1]
    gps = np.asarray(json.loads(text.strip(' ;\n')))
    step = np.linalg.norm(np.roll(gps, -1, axis=0) - gps, axis=1)
    progress = np.r_[0., np.cumsum(step[:-1])] / step.sum()
    mapped = shapely.line_locate_point(line, shapely.points(gps[:, [0, 2]]))
    drift = (mapped - progress*line.length + line.length/2) % line.length - line.length/2
    drift = gaussian_filter1d(drift, 2, mode='wrap')
    count = round(line.length/4)
    t = np.arange(count)/count
    s = t*line.length + np.interp(t, progress, drift, period=1)
    if np.min(np.diff(s)) <= 0:
        raise ValueError('Route doubles back along an NVDB link')
    return s % line.length


def spans(line, stations, kind):
    # Each object may cover many links. Use its split segments: a single
    # resurfacing job can extend beyond either end of the ridden road.
    order = np.argsort(stations)
    sorted_s = stations[order]
    for segment, tags in layers(kind):
        if not on_route(segment):
            continue
        coords = geometry(segment).coords
        a, b = (line.project(shapely.Point(coords[i])) for i in (0, -1))
        i, j = np.searchsorted(sorted_s, sorted((a, b)))
        ids = order[i:j] if abs(a-b) < line.length/2 else np.r_[order[j:], order[:i]]
        if ids.size:
            yield ids, tags


def profile(line):
    s = stations(line)
    n = len(s)
    xy = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    # Round sharp junction vertices enough for both road edges to turn without folding.
    xy = gaussian_filter1d(xy, 1.5, axis=0, mode='wrap')
    width, material, edge, centre = np.zeros((4, n))
    for ids, tags in spans(line, s, 241):
        width[ids] = tags['Dekkebredde, gjennomsnitt']
        material[ids] = ASPHALT[tags['Massetype']]
    for ids, tags in spans(line, s, 838):
        # FKB includes flared junctions and bus bays. Those get their own geometry.
        measured = tags['Dekkebredde, median']
        if not width[ids].any() or measured <= np.median(width[ids])+1:
            width[ids] = measured
    for ids, tags in spans(line, s, 99):
        code = tags['Type'].split('(')[-1].rstrip(')')
        if tags.get('Bruksområde') == 'Midtlinje':
            centre[ids] = CENTRE[code]
        elif tags.get('Bruksområde') == 'Kantlinje':
            edge[ids] = EDGE[code]
    print(f'{line.length:.1f} m NVDB centre line; widths {np.mean(width>0):.2%}, surfaces {np.mean(material>0):.2%}')
    # Recently realigned links can lack a paving record. Interpolate their width;
    # use neutral asphalt there, without inventing a recorded mix or markings.
    known = np.flatnonzero(width)
    width = np.interp(np.arange(n), known, width[known], period=n)
    width = gaussian_filter1d(width, 2, mode='wrap')
    print(f'Paved width {width.min():.2f}–{width.max():.2f} m; centre paint {np.mean(centre>0):.2%}')
    records = np.empty(n, dtype=[('x', '<i4'), ('z', '<i4'), ('width', '<u2'), ('surface', 'u1'), ('paint', 'u1')])
    records['x'], records['z'] = np.rint(xy.T*1000)
    records['width'] = np.rint(width*100)
    records['surface'] = material
    records['paint'] = edge + centre
    records.tofile(WORLD/'road.bin')


def junctions(line):
    # NVDB has centre lines even for many private driveways. Use the local OSM
    # export for surface tags and for paths missing from the vehicle network.
    data = WORLD.parent/'output/averoy_world'
    west, south, *_ = json.loads((data/'metadata.json').read_text())['bounds']
    osm = gpd.read_file(data/'roads_averoy.geojson')
    ways = shapely.transform(osm.geometry.array, lambda e, n: local(e+west, n+south), interleaved=False)
    corridor = line.buffer(500)
    selected = shapely.intersects(ways, corridor) & (osm.tunnel != 'yes').to_numpy()
    ways, osm = ways[selected], osm[selected].reset_index(drop=True)
    osm_index = shapely.STRtree(ways)
    paving = defaultdict(list)
    for segment, tags in layers(241):
        paving[segment['veglenkesekvensid']].append((segment, tags))
    shapes, colours, links = [], [], []
    unpaved = {'ground', 'gravel', 'fine_gravel', 'compacted', 'dirt', 'unpaved', 'grass', 'sand'}
    for link in objects('network'):
        if link['type'].startswith('DETALJERT') or link['typeVeg'] in ('Trapp', 'Gangfelt'):
            continue
        way = geometry(link)
        if not corridor.intersects(way):
            continue
        links.append(way)
        if on_route(link):
            continue
        kind = link['typeVeg']
        category = link.get('vegsystemreferanse', {}).get('vegsystem', {}).get('vegkategori')
        width = {'Fortau': 1.8, 'Gangveg': 2, 'Gang- og sykkelveg': 2.5}.get(kind, 3.3 if category in ('P', 'S') else 4.5)
        middle = way.interpolate(.5, normalized=True)
        nearest = osm_index.nearest(middle)
        dirt = kind == 'Traktorveg' or category == 'S'
        if middle.distance(ways[nearest]) < 4:
            tag = osm.iloc[nearest]
            dirt = tag.surface in unpaved or (tag.surface == 'unknown' and tag.highway in ('path', 'track'))
        pos = (link['startposisjon'] + link['sluttposisjon'])/2
        for seg, tags in paving[link['veglenkesekvensid']]:
            if seg['startposisjon'] <= pos <= seg['sluttposisjon']:
                width = tags['Dekkebredde, gjennomsnitt']
                dirt = tags['Massetype'] == 'Grus'
                break
        shapes.append(way.buffer(width/2, quad_segs=3))
        colours.append(100 if dirt else 255)
    network = shapely.STRtree(links)
    tracks = trails(line, corridor, network)
    for way, width in tracks:
        shapes.append(way.buffer(width/2, quad_segs=3))
        colours.append(100)
    mapped = shapely.STRtree([way for way, _ in tracks])
    for way, tag in zip(ways, osm.itertuples()):
        if tag.highway in ('path', 'track'):
            width = 1.6 if tag.highway == 'path' else 2.8
            for branch in missing(way, mapped, 8):
                for part in missing(branch, network, 2.5):
                    shapes.append(part.buffer(width/2, quad_segs=3))
                    colours.append(100 if tag.surface in unpaved or tag.surface == 'unknown' else 255)
            continue
        mid = way.interpolate(.5, normalized=True)
        if mid.distance(links[network.nearest(mid)]) < (2.5 if tag.highway == 'cycleway' else 6):
            continue
        width = 2.5 if tag.highway == 'cycleway' else 3.3
        shapes.append(way.buffer(width/2, quad_segs=3))
        colours.append(100 if tag.surface in unpaved else 255)
    print(f'{len(links)} nearby NVDB links; {len(shapes)} connecting roads and paths')
    _atlas(line, shapes, colours)


def _atlas(line, shapes, colours):
    # The base export skips empty OSM tiles. Select again after merging the
    # surveys so even a lone footpath gets a tile within 225 m of the ride.
    index = shapely.STRtree(shapes)
    area = line.buffer(225 + 512/np.sqrt(2) + 10)
    shapely.prepare(area)
    left, top, right, bottom = (int(v//512) for v in area.bounds)
    cells = []
    atlas = np.zeros((2048, 2048), dtype='uint8')
    for a in range(left, right+1):
        for b in range(top, bottom+1):
            x, z = a*512, b*512
            if not area.contains(shapely.Point(x+256, z+256)):
                continue
            ids = index.query(shapely.box(x, z, x+512, z+512), predicate='intersects')
            if not ids.size:
                continue
            i = len(cells)
            cells.append([a, b])
            r, c = i%16//4*512, i%4*512
            # Paint asphalt last so marked routes never turn streets into dirt.
            rasterize([(shapes[j], colours[j]) for j in sorted(ids, key=colours.__getitem__)],
                      out=atlas[r:r+512, c:c+512], transform=from_origin(x, z, 1, -1))
            if i%16 == 15:
                Image.fromarray(atlas).save(WORLD/f'lanes{i//16}.png')
                atlas.fill(0)
    if len(cells)%16:
        Image.fromarray(atlas).save(WORLD/f'lanes{len(cells)//16}.png')
    for path in WORLD.glob('lanes*.png'):
        if int(path.stem[5:])*16 >= len(cells):
            path.unlink()
    metadata = WORLD/'districts.js'
    terrain = metadata.read_text().split('export const roadCells = ')[0]
    metadata.write_text(terrain + f'export const roadCells = {json.dumps(cells, separators=(",", ":"))};\n')
    print(f'{len(cells)} road and trail districts')


if __name__ == '__main__':
    import nvdb_drainage
    import nvdb_roadside
    import nvdb_signs
    import nvdb_structures
    loop = centreline()
    profile(loop)
    junctions(loop)
    nvdb_signs.build()
    nvdb_roadside.build()
    nvdb_structures.build(loop)
    nvdb_drainage.build()
