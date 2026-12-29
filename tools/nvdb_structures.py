"""NVDB 57, 60, 62: cuttings, bridge decks and retaining walls on the Averøya loop."""
import json

import numpy as np
import rasterio
from rasterio.windows import Window
from scipy.ndimage import gaussian_filter1d
import shapely as sh

from nvdb import CACHE, WORLD, local
from nvdb_roadside import coordinates, surveyed, verge
from scenery import utm


def bridges():
    for geometry, _, attrs in surveyed(60):
        # The bridge register also contains a closed alignment, a retaining wall
        # (type 62) and two buried crossings handled by the drainage layer.
        if attrs['Status'].strip() != 'Trafikkert' or not attrs['Byggverkstype'].startswith(('Platebru', 'Ribbeplatebru')):
            continue
        p = sh.LineString(coordinates(geometry)).interpolate(.5, normalized=True)
        yield [round(p.x, 2), round(p.y, 2), attrs['Lengde'], attrs['Bredde'], attrs['Lengste spenn']]


def slope_foot(dtm, points, side, start, stop):
    # Where NVDB supplies only a road reference, look outwards for the first
    # steep rise on the 1 m DTM. Fit the toe, not the crest of the hillside.
    tangent = np.gradient(points, axis=0)
    normal = side * np.column_stack((-tangent[:, 1], tangent[:, 0]))
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    offsets = np.arange(start, stop+3)
    probe = points[:, None, :] + normal[:, None, :] * offsets[None, :, None]
    e, n = utm(*probe.transpose(2, 0, 1))
    cols, rows = (v.astype(int) for v in ~dtm.transform * (e, n))
    window = Window(cols.min(), rows.min(), np.ptp(cols)+1, np.ptp(rows)+1)
    h = dtm.read(1, window=window)[rows-rows.min(), cols-cols.min()]
    gain = h[:, 2:] - h[:, :-2]
    distance = offsets[np.argmax(gain - .14*(offsets[:-2]-start), axis=1)]
    return points + normal * gaussian_filter1d(distance.astype(float), 1.5)[:, None]


def banks(line, dtm, kind):
    # A secondary reference may cover part of a longer cut on the very same
    # verge. Resolve coincident axis runs; separately surveyed lines stay put.
    covered = {-1: [], 1: []}
    rows = sorted(surveyed(kind), key=lambda row: sh.from_wkt(row[0]['wkt']).length, reverse=True)
    for geometry, segment, attrs in rows:
        path = sh.transform(sh.force_2d(sh.from_wkt(geometry['wkt'])), local, interleaved=False)
        own = geometry['egengeometri']
        if segment.get('sideposisjon'):
            side = verge(segment)
        else:
            mid = path.interpolate(.5, normalized=True)
            s = line.project(mid)
            a, b = line.interpolate(s-1), line.interpolate(s+1)
            side = 1 if (b.x-a.x)*(mid.y-a.y) > (b.y-a.y)*(mid.x-a.x) else -1
        if not own:
            for previous in covered[side]:
                if previous.intersects(path):
                    path = path.difference(previous)
            if path.is_empty:
                continue
            covered[side].append(path.buffer(.1))
        if kind == 57:
            style = 'rock' if attrs['Type'] == 'Bergskjæring' else 'earth'
            height = attrs['Høyde, middel']
            slope = {'Vertikal': 0, '10:1': .1, 'Slakere enn 10:1': .35}.get(
                attrs.get('Helning, bergskjæring'), 1.25 if style == 'earth' else .2)
        else:
            style = 'stone' if attrs.get('Type', '').startswith('Naturstein') else 'concrete'
            height = attrs.get('Høyde, synlig, gjennomsnitt', 1)
            # Negative heights support the downhill side of the road.
            if attrs.get('Bruksområde') == 'Støtte opp fyllingsskråning':
                height = -height
        for part in sh.get_parts(path):
            if part.length < .5:
                continue
            steps = max(1, round(part.length / (1.6 if kind == 57 else 2.4)))
            samples = sh.line_interpolate_point(part, np.linspace(0, part.length, steps+1))
            points = sh.get_coordinates(samples)
            if not own and height > 0:
                start = 11 if attrs.get('Nærmeste objekt til bergskjæring') == 'Gang-/sykkelveg' else 5
                direction = 1 if line.project(samples[-1]) > line.project(samples[0]) else -1
                points = slope_foot(dtm, points, side*direction, start, 16 if kind == 57 else 8)
            yield [style, side, height, *([slope] if kind == 57 else []), points.round(2).ravel().tolist()]


def build(line):
    with rasterio.open(CACHE.parent/'terrain.tif') as dtm:
        data = {'decks': list(bridges()), 'walls': list(banks(line, dtm, 62)), 'cuts': list(banks(line, dtm, 57))}
    with (WORLD/'structures.js').open('w') as out:
        out.write('// Statens vegvesen NVDB (NLOD); slope offsets derived from © Kartverket DTM 1 (CC BY 4.0).\n')
        for name, rows in data.items():
            out.write(f'export const {name} = ')
            json.dump(rows, out, separators=(',', ':'), allow_nan=False)
            out.write(';\n')
    print('NVDB structures:', {name: len(rows) for name, rows in data.items()})
