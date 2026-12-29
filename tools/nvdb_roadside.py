"""Compile NVDB roadside equipment for the Averøya circuit (Statens vegvesen, NLOD)."""
import json

import numpy as np
from shapely import LineString, from_wkt, get_coordinates, line_interpolate_point

from nvdb import WORLD, centreline, local, objects, on_route


def surveyed(kind):
    # A single rail can have several link references. Keep its own polyline once.
    for obj in objects(kind):
        segment = next((seg for seg in obj['vegsegmenter'] if on_route(seg)), None)
        if segment:
            yield obj['geometri'], segment, {a['navn']: a.get('verdi') for a in obj['egenskaper']}


def coordinates(geometry):
    return np.column_stack(local(*get_coordinates(from_wkt(geometry['wkt'])).T))


def verge(segment):
    # The laid course runs against increasing chainage on 6072, with it on 64.
    forward = segment['vegsystemreferanse']['vegsystem']['nummer'] == 64
    return 1 if (segment['sideposisjon'] == 'H') == forward else -1


def rails():
    road = centreline()
    for geometry, segment, attrs in surveyed(5):
        if attrs['Bruksområde'] == 'Gang/sykkelveg':
            continue
        rail = LineString(coordinates(geometry))
        if segment.get('sideposisjon'):
            side = verge(segment)
        else:
            # Some measured rails have no H/V. Positive cross product is right
            # in the east/south world frame.
            p = rail.interpolate(.5, normalized=True)
            s = road.project(p)
            a, b = road.interpolate(s-1), road.interpolate(s+1)
            side = 1 if (b.x-a.x)*(p.y-a.y) > (b.y-a.y)*(p.x-a.x) else -1
        kind = attrs['Rekkverkstype']
        if 'betong' in kind.lower():
            profile = 'concrete'
        elif kind.startswith('Brurekkverk'):
            profile = 'bridge'
        elif kind.startswith('Stålrør'):
            profile = 'tube'
        else:
            profile = 'wood' if 'trestolper' in kind else 'steel'
        # Sample at post centres, preserving both ends including curved returns.
        bays = max(1, round(rail.length / attrs.get('Stolpeavstand', 4)))
        points = line_interpolate_point(rail, np.linspace(0, rail.length, bays+1))
        yield [profile, side, get_coordinates(points).round(2).ravel().tolist()]


def lights():
    # Belysningspunkt (87) supplies the position and use; Lysmast (181) at
    # the same road reference supplies the material and occasional height.
    def key(segment):
        return segment['veglenkesekvensid'], segment['relativPosisjon']

    masts = {key(seg): attrs for _, seg, attrs in surveyed(181)}
    for geometry, segment, attrs in surveyed(87):
        if attrs['Plassering'] != 'Lysmast' or attrs['Bruksområde'] not in ('Veg/gate', 'Vegkryss'):
            continue
        mast = masts.get(key(segment), {})
        steel = mast.get('Type', '').startswith('Stål')
        height = mast.get('Mastelengde, synlig', 9 if steel else 8)
        # Without a survey point NVDB returns a point on the axis; use H/V.
        side = 0 if geometry['egengeometri'] else verge(segment)
        yield [*coordinates(geometry)[0].round(2).tolist(), side, steel, height]


def reflectors():
    # Type 20 is linear, even for single delineators; keep the short runs.
    for geometry, segment, _ in surveyed(20):
        line = LineString(coordinates(geometry))
        for fraction in ((0, 1) if line.length > 20 else (.5,)):
            point = line.interpolate(fraction, normalized=True)
            yield [round(point.x, 2), round(point.y, 2), verge(segment)]


def build():
    data = {'rails': list(rails()), 'lights': list(lights()), 'reflectors': list(reflectors())}
    with (WORLD / 'fixtures.js').open('w') as out:
        out.write('// Statens vegvesen NVDB (NLOD): rekkverk, belysningspunkt, lysmast, kantstolper/refleks.\n')
        for name, rows in data.items():
            out.write(f'export const {name} = ')
            json.dump(rows, out, separators=(',', ':'))
            out.write(';\n')
    print('NVDB roadside:', len(data['rails']), 'rails,', len(data['lights']), 'streetlights,',
          len(data['reflectors']), 'reflector placements')
