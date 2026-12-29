"""Apply Kartverket DOM, Matrikkelen and NIBIO to the Averøya world after pipeline/game.py.

Run with the GIS project's Python environment. Only the compact world assets belong
on the web server; the native survey and downloaded maps stay in the GIS cache.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import rasterio
import shapely
from PIL import Image
from pyproj import Transformer
from rasterio.windows import Window
from scipy.ndimage import maximum_filter, uniform_filter
from scipy.spatial import cKDTree

from dom import surface_model
from matrikkelen import classify
from nibio import land_maps

# Same local frame as the Garmin recording in pipeline/game.py. Positive z is south.
UTM = Transformer.from_crs(4326, 25832, always_xy=True)
LON_SCALE = 111320 * np.cos(np.radians(63))


def utm(x, z):
    return UTM.transform(7.55 + x / LON_SCALE, 63 - z / 110574)


def read_array(path, name):
    text = path.read_text().split(f'export const {name} = ', 1)[1]
    return json.loads(text.split(';', 1)[0])


class Classes:
    """Nearest-neighbour lookup without interpolating land or species codes."""
    def __init__(self, path):
        with rasterio.open(path) as src:
            self.inverse = ~src.transform
            self.values = src.read(1)

    def at(self, e, n):
        x, y = self.inverse * (e, n)
        rows, cols = self.values.shape
        inside = (x >= 0) & (y >= 0) & (x < cols) & (y < rows)
        result = np.zeros(x.shape, dtype=np.uint8)
        result[inside] = self.values[y[inside].astype(int), x[inside].astype(int)]
        return result


def land_cover(world, species, land):
    def paint(rgb, x, z):
        e, n = utm(x, z)
        use = land.at(e, n)
        # Keep the OSM coastline and lakes. SR16 resolves stands within broader land classes.
        cover = rgb[..., 2]
        dry = cover < 4
        cover[dry & (use == 3)] = 0
        cover[dry & (use == 2)] = 2
        cover[dry & ((use == 1) | (species.at(e, n) != 0))] = 1

    relief = np.array(Image.open(world / 'relief.png'))
    for row in range(0, 1440, 96):
        z, x = np.mgrid[row:row+96, :1920]
        paint(relief[row:row+96], (x-960)*16, (z-720)*16)
    detail = np.array(Image.open(world / 'detail.png'))
    dz, dx = np.mgrid[:256:4, :256:4]
    for i, (a, b) in enumerate(read_array(world / 'districts.js', 'terrainCells')):
        r, c = i//32*64, i%32*64
        paint(detail[r:r+64, c:c+64], a*256+dx, b*256+dz)
    return relief, detail


def roofs(houses, dom):
    measured = 0
    for house in houses:
        kind, ground, outline = house[5], house[7], house[8]
        if kind in ('church', 'stave'):  # the custom towers have separate roof geometry
            continue
        e, n = utm(*np.asarray(outline).T)
        col, row = ~dom.transform * (e, n)
        footprint = shapely.Polygon(np.column_stack((col, row)))
        left, top = int(col.min()), int(row.min())
        width, height = int(col.max())-left+1, int(row.max())-top+1
        y, x = np.mgrid[:height, :width]
        inside = shapely.contains_xy(footprint, x+left+.5, y+top+.5)
        z = dom.read(1, window=Window(left, top, width, height), masked=True)
        samples = z[inside].compressed() - ground
        # Reject absent roofs and overhanging tree tips. A high percentile recovers
        # the ridge rather than the mean of the two pitched faces.
        if len(samples) < max(5, inside.sum()*.65):
            continue
        median, ridge = np.percentile(samples, [50, 85])
        if 2 <= median <= ridge <= 30 and ridge-median < 5:
            house[6] = round(float(ridge), 1)
            measured += 1
    print(f'DOM roof estimates: {measured}/{len(houses)}')
    if not measured:
        raise ValueError('No valid roofs in the surface survey')


def crowns(dom, dtm, route):
    # Use a halo around each tile so maxima on boundaries are counted exactly once.
    block, pad, reach = 1024, 3, 340
    dx, dy = ~dtm.transform * dom.transform * (0, 0)
    if dom.crs != dtm.crs or dom.res != (1, 1) or dtm.res != dom.res or (dx, dy) != (round(dx), round(dy)):
        raise ValueError('DOM and DTM must share a 1 m UTM grid')
    for row in range(0, dom.height, block):
        for col in range(0, dom.width, block):
            centre = dom.transform * (col+block/2, row+block/2)
            if route.query(centre)[0] > reach + block/np.sqrt(2):
                continue
            size = block + 2*pad
            left, top = col-pad, row-pad
            h = dom.read(1, window=Window(left, top, size, size), boundless=True)
            h -= dtm.read(1, window=Window(left+dx, top+dy, size, size), boundless=True)
            h[~np.isfinite(h) | (h < 2) | (h > 40)] = 0
            # A crown needs neighbours above ground, not just a solitary pole or wire.
            density = uniform_filter((h > 0).astype('float32'), size=5)
            peaks = (h >= 3.5) & (density >= .36) & (h == maximum_filter(h, size=7))
            j, i = np.nonzero(peaks[pad:-pad, pad:-pad])
            e, n = dom.transform * (i+col+.5, j+row+.5)
            distance = route.query(np.column_stack((e, n)), distance_upper_bound=reach)[0]
            keep = np.isfinite(distance) & (distance > 10)
            yield np.column_stack((e[keep], n[keep], h[j[keep]+pad, i[keep]+pad], distance[keep]))


def tree_records(peaks, species):
    # Keep the tallest local summit per patch. Sparse verges keep isolated trees;
    # distant stands use fewer instances without inventing trees in clearings.
    e, n, h, distance = peaks.T
    band = np.searchsorted([40, 120], distance)
    spacing = np.array([7, 12, 18])[band]
    keys = np.column_stack((band, e//spacing, n//spacing))
    order = np.argsort(-h, kind='stable')
    chosen = order[np.unique(keys[order], axis=0, return_index=True)[1]]
    e, n, h = e[chosen], n[chosen], h[chosen]
    lon, lat = UTM.transform(e, n, direction='INVERSE')
    # Six bytes per tree, decoded in roadside.js: half-metres east and south,
    # canopy height in 20 cm units, SR16 dominant species (0 outside mapped stands).
    records = np.empty(len(h), dtype=[('x', '<i2'), ('z', '<i2'), ('h', 'u1'), ('kind', 'u1')])
    records['x'] = np.rint((lon-7.55)*LON_SCALE*2)
    records['z'] = np.rint((63-lat)*110574*2)
    records['h'] = np.rint(h*5)
    records['kind'] = species.at(e, n)
    print('Crown candidates by species (unclassified, spruce, pine, deciduous):', np.bincount(records['kind']))
    if not records['kind'].any():
        raise ValueError('No mapped stands overlap the canopy survey')
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--world', type=Path, default=Path(__file__).resolve().parents[2]/'aaveroya-ride/Averoya')
    parser.add_argument('--cache', type=Path, default=Path.home()/'.cache/averoy-gis/averoy_world')
    args = parser.parse_args()
    world = args.world
    track = np.asarray(read_array(world / 'track.js', 'track'))
    xy = np.column_stack(utm(track[:, 0], track[:, 2]))
    houses = read_array(world / 'houses.js', 'houses')
    classify(houses, args.cache)
    species, land = map(Classes, land_maps(args.cache))
    with rasterio.open(surface_model(args.cache, xy)) as dom, rasterio.open(args.cache/'terrain.tif') as dtm:
        roofs(houses, dom)
        trees = tree_records(np.concatenate(list(crowns(dom, dtm, cKDTree(xy)))), species)
    relief, detail = land_cover(world, species, land)
    Image.fromarray(relief).save(world/'relief.png')
    Image.fromarray(detail).save(world/'detail.png')
    trees.tofile(world/'trees.bin')
    (world/'houses.js').write_text('// © Kartverket NHM DTM 1 + DOM 1 and Matrikkelen – Bygningspunkt (CC BY 4.0).\n'
                                   '// © OpenStreetMap contributors (ODbL 1.0). Optional final field: grouped building use.\n'
                                   'export const houses = ' + json.dumps(houses, separators=(',', ':'), allow_nan=False) + ';\n')


if __name__ == '__main__':
    main()
