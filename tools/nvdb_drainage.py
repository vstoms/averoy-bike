"""Compile visible NVDB drainage features beside the Averøya loop (NLOD)."""
import json
from math import atan2, ceil

import numpy as np
from scipy.spatial import cKDTree
from shapely import LineString, Point, from_wkt, get_coordinates, get_parts, line_interpolate_point

from nvdb import WORLD, centreline
from nvdb_roadside import coordinates, surveyed, verge


def ditches():
    for geometry, segment, attrs in surveyed(80):
        if attrs['Type'] not in ('Dyp sidegrøft', 'Grunn sidegrøft'):
            continue
        deep = attrs['Type'] == 'Dyp sidegrøft'
        width = attrs.get('Bredde, topp', 1.9 if deep else 1.45)
        depth = attrs.get('Dybde', .6 if deep else .3)
        # Do not span gaps between disconnected pieces of a multi-line.
        points = coordinates(geometry)
        start = 0
        for part in get_parts(from_wkt(geometry['wkt'])):
            end = start + len(part.coords)
            xy = points[start:end]
            start = end
            if part.length < 1:
                continue
            if geometry['egengeometri']:
                line = LineString(xy)
                samples = line_interpolate_point(line, np.linspace(0, line.length, ceil(line.length/5)+1))
                yield [0, width, depth, get_coordinates(samples).round(2).ravel().tolist()]
            elif segment.get('sideposisjon') in ('H', 'V'):
                # Referenced runs follow the road exactly; encode only the ends.
                yield [verge(segment), width, depth, xy[[0, -1]].round(2).ravel().tolist()]


def covers(sumps):
    for geometry, segment, attrs in sumps:
        lid = attrs.get('Lokk/rist, type')
        if not lid:
            continue
        if lid.startswith('Tett lokk'):
            kind = 'concrete' if 'betong' in lid else 'iron'
        else:
            kind = {'Kuppelrist, høy': 'high', 'Kuppelrist, lav': 'low', 'Åpen': 'open'}.get(lid, 'flat')
        width = attrs.get('Diameter, åpning') or attrs.get('Diameter') or attrs.get('Bredde1, firkantkum') or .65
        side = 0 if geometry['egengeometri'] else verge(segment)
        yield [*coordinates(geometry)[0].round(2).tolist(), side, attrs.get('Avstand fra vegkant', 0), width, kind]


def mouths(road, sumps):
    # A pipe may terminate inside a sump rather than in daylight. NVDB line
    # direction isn't consistently upstream: match the surveyed covers first.
    pits = cKDTree([coordinates(g)[0] for g, _, _ in sumps if g['egengeometri']])
    for geometry, segment, attrs in surveyed(79):
        width = attrs.get('Diameter, innvendig') or attrs.get('Bredde, innvendig') or 300
        height = attrs.get('Høyde, innvendig') or width
        material = {'Plast': 'plastic', 'Stål': 'steel', 'Naturstein': 'stone'}.get(attrs.get('Materialtype'), 'concrete')
        if 'Bredde, innvendig' in attrs and material == 'concrete':
            material = 'box'
        profile = [width/1000, height/1000, material]
        points = coordinates(geometry)
        if len(points) > 1:
            ends = [attrs.get('Type innløp', ''), attrs.get('Type utløp', '')]
            hidden = [end.startswith('Kum') for end in ends]
            distances = pits.query(points[[0, -1]])[0]
            z = list(from_wkt(geometry['wkt']).coords)
            inlet = 0 if z[0][-1] >= z[-1][-1] else 1
            if hidden[0] != hidden[1] and min(distances) < 1:
                inlet = int(np.argmin(distances)) if hidden[0] else int(np.argmax(distances))
            notes = attrs.get('Tilleggsinformasjon', '').lower()
            if any(word in notes for word in ('overfylt', 'videreført', 'ukjent utløp', 'tett utløp', 'finner ikkje')):
                hidden[1] = True
            for index, (i, j) in enumerate(((0, 1), (-1, -2))):
                end = 0 if index == inlet else 1
                if hidden[end] or distances[index] < .85:
                    continue
                if not ends[end] and (hidden[1-end] or attrs.get('Tilknyttet lukka dren') == 'Ja'):
                    continue
                dx, dz = points[i]-points[j]
                yield [*points[i].round(2).tolist(), 0, round(atan2(dx, dz), 3), *profile]
        elif geometry['egengeometri']:
            # Single measured mouth: do not invent the other end.
            p = Point(points[0])
            q = road.interpolate(road.project(p))
            yield [*points[0].round(2).tolist(), 0, round(atan2(p.x-q.x, p.y-q.y), 3), *profile]
        elif segment.get('sideposisjon') == 'M':
            # Across the carriageway. The point marks the crossing, not a lid.
            for side in (-1, 1):
                yield [*points[0].round(2).tolist(), side, None, *profile, attrs.get('Lengde', 0)/2]
        elif segment.get('sideposisjon') in ('H', 'V'):
            # H/V pipes run along one verge, typically beneath an entrance.
            station = road.project(Point(points[0]))
            for direction in (-1, 1):
                s = (station + direction*attrs.get('Lengde', 9)/2) % road.length
                p = road.interpolate(s)
                q = road.interpolate((s-direction) % road.length)
                yield [round(p.x, 2), round(p.y, 2), verge(segment), round(atan2(p.x-q.x, p.y-q.y), 3), *profile]

    # Helsetbrua is a precast box in fill, registered as a bridge. The other
    # fill bridge is a corrugated tube already present in type 79.
    for geometry, _, attrs in surveyed(60):
        if attrs.get('Brukategori') == 'Bru i fylling' and attrs['Byggverkstype'].startswith('Kulvert'):
            p = LineString(coordinates(geometry)).interpolate(.5, normalized=True)
            for side in (-1, 1):
                yield [round(p.x, 2), round(p.y, 2), side, None, attrs['Bredde'], 2, 'box']


def build():
    sumps = list(surveyed(83))
    # Adjacent outlets can share a bank (e.g. Stokkåbrua). Reserve the larger
    # opening before allowing a narrow pipe's grass clearing to displace it.
    outlets = sorted(mouths(centreline(), sumps), key=lambda row: row[4], reverse=True)
    data = {'ditches': list(ditches()), 'covers': list(covers(sumps)), 'mouths': outlets}
    with (WORLD/'drains.js').open('w') as out:
        out.write('// Statens vegvesen NVDB (NLOD): grøft, kum, stikkrenne og kulvert (80, 83, 79, 60).\n')
        for name, rows in data.items():
            out.write(f'export const {name} = ')
            json.dump(rows, out, separators=(',', ':'))
            out.write(';\n')
    print('NVDB drainage:', len(data['ditches']), 'open runs,', len(data['covers']), 'covers,',
          len(data['mouths']), 'culvert mouths')
