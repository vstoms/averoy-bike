"""Roadside plates and stops on the Averøya loop. Statens vegvesen, NVDB (NLOD)."""
from collections import Counter, defaultdict
import json
import re

import numpy as np
import shapely as sh

from nvdb import WORLD, centreline, local, objects, on_route


def attributes(obj):
    return {p['navn']: p['verdi'] for p in obj['egenskaper']}


def sites(kind):
    for obj in objects(kind):
        if not any(on_route(seg) for seg in obj['vegsegmenter']):
            continue
        ref = obj['lokasjon']['vegsystemreferanser'][0]
        # Fv6072 runs against NVDB chainage, Fv64 with it. Which verge a
        # pole stands on and which way an individual plate faces are distinct.
        forward = 1 if ref['vegsystem']['nummer'] == 64 else -1
        side = forward * {'V': -1, 'H': 1}.get(ref['metrertLokasjon'].get('sideposisjon'), 0)
        shape = sh.force_2d(sh.from_wkt(obj['geometri']['wkt']))
        yield sh.transform(shape, local, interleaved=False), ref, forward, side, attributes(obj)


def section(ref):
    return ref['vegsystem']['nummer'], ref['strekning']['strekning']


def speed_changes():
    """At paired 362/364 plates some recorded directions contradict one another.
    Resolve those from the posted limit on each side of the change (type 105).
    """
    limits = defaultdict(list)
    for obj in objects(105):
        for ref in obj['lokasjon']['vegsystemreferanser']:
            if on_route({'vegsystemreferanse': ref}):
                s = ref['strekning']
                limits[section(ref)].append((s['fra_meter'], s['til_meter'], attributes(obj)['Fartsgrense']))
    changes = defaultdict(list)
    for key, spans in limits.items():
        spans.sort()
        for (_, end, before), (start, _, after) in zip(spans, spans[1:]):
            if abs(end-start) < 1 and before != after:
                changes[key].append((start, before, after))
    return changes


SYMBOLS = {'100.1', '100.2', '102.1', '102.2', '106.1', '142', '146.3', '146.4',
           '156', '206', '210', '512', '610', '640.10', '723.15', '810.H90', '810.V90',
           '902H', '902V', '906H', '906V', '906VH'}


def legend(code, props):
    """Decode NVDB's inline symbol references, not the prose sign description."""
    if code in SYMBOLS:
        return code
    text = props.get('Tekst', '')
    if code == '755' and text == '1':
        return code
    if code in ('727.1', '802', '804', '808.161', '808.175') and text:
        return f'{code}|{text}'
    if code in ('600', '560') and '@640.10@' in text:
        return '600|' + text.replace('@640.10@', '').strip()
    if code not in ('713.V', '713.H', '701.1', '725.1'):
        return None
    if code == '701.1':
        code += '.V' if '@35@' in text else '.H'
    color = {'Hvit': 'white', 'Brun': 'brown', 'Gul': 'yellow'}.get(props.get('Farge'))
    route = '@723.15@' in text or '@708.3@' in text
    icons = re.findall(r'@(611|618|622|626|640\.10|650\.10|773|790\.15)@', text)
    label = ' '.join(re.sub(r'@[^@]*@|[¤$]64[¤$]', ' ', text).split())
    if not label and not icons:
        return None
    if not color:
        color = 'white' if icons else 'yellow'
    return f'{code}|{label}|{color}|' + ('64' if route else ','.join(icons))


def xy(point):
    return [round(point.x, 2), round(point.y, 2)]


def plates(line):
    changes = speed_changes()
    poles = defaultdict(dict)
    bus = []
    for point, ref, forward, side, props in sites(96):
        code = props.get('Skiltnummer', '').partition(' ')[0]
        facing = props.get('Ansiktsside, rettet mot')
        # Parallel plates face access roads, not the rider. VT/HT is a spur.
        if ref['metrertLokasjon'].get('sideposisjon') in ('VT', 'HT'):
            continue
        direction = {'Trafikk i metreringsretning': forward, 'Trafikk mot metreringsretning': -forward,
                     'Tosidig': 0}.get(facing)
        if direction is None:
            continue
        if code.startswith(('362.', '364.')):
            speed = int(code.split('.')[1])
            at = ref['strekning']['meter']
            for metre, before, after in changes[section(ref)]:
                if abs(at-metre) <= 40 and speed in (before, after):
                    direction = forward if (speed == after) == code.startswith('362.') else -forward
                    break
            face = code
        else:
            face = legend(code, props)
        if not face:
            continue
        if code == '512':
            bus.append(point)
        order = int(props.get('Plasseringskode', 20 if code == '206' or code.startswith('8') else 10))
        for way in (direction,) if direction else (1, -1):
            poles[tuple(xy(point))][way, face] = order

    # A few stop records explicitly specify a plate but have no type 96 object.
    # Don't infer a sign just because there's a stop or a shelter at the site.
    for shape, _, _, side, props in sites(487):
        if props.get('Holdeplasskilt') != 'Ja, standard skiltplate':
            continue
        if any(shape.distance(p) < 20 for p in bus):
            continue
        point = shape.centroid
        # A quay can be referenced to the carriageway instead of the pavement.
        # Project such records to the recorded verge. For surveyed points use
        # the actual side; some stops have swapped H/V attributes.
        s = line.project(point)
        a, b = line.interpolate(s-1), line.interpolate(s+1)
        if point.distance(line) < 3:
            p = line.interpolate(s)
            point = sh.Point(p.x-(b.y-a.y)*side*3, p.y+(b.x-a.x)*side*3)
        else:
            side = 1 if (b.x-a.x)*(point.y-a.y) > (b.y-a.y)*(point.x-a.x) else -1
        poles[tuple(xy(point))][side, '512'] = 10

    # Consolidate repeat registrations of the same face at virtually the same site.
    seen = defaultdict(list)
    result = []
    for (x, z), stack in poles.items():
        faces = {1: [], -1: []}
        for key in sorted(stack, key=stack.get):
            way, face = key
            radius = 12 if face.startswith('727.') else 1
            if any((x-px)**2 + (z-pz)**2 < radius**2 for px, pz in seen[key]):
                continue
            seen[key].append((x, z))
            faces[way].append(face)
        if faces[1] or faces[-1]:
            result.append([x, z, faces[1], faces[-1]])
    return result


def shelters():
    for point, _, _, _, props in sites(25):
        yield [*xy(point), props.get('Lengde, utvendig', 3), props.get('Fri dybde innvendig', 1.4),
               props['Materialtype'], int(props.get('Sittemulighet') == 'Ja')]


def bus_bays(line):
    """Sample the inside and outside of the paved footprint across the road.
    Fv6072 has only longitudinal extents; leave the taper to the renderer there.
    """
    for shape, _, _, side, props in sites(47):
        if props.get('Bruksområde') != 'Busslomme':
            continue
        if shape.geom_type == 'LineString':
            yield [*xy(shape.interpolate(.5, normalized=True)), side, round(shape.length, 1)]
            continue
        stations = sh.line_locate_point(line, sh.points(sh.get_coordinates(shape)))
        start, end = stations.min(), stations.max()
        middle = line.interpolate((start+end)/2)
        profile = []
        for s in np.linspace(start+.1, end-.1, int((end-start)/2)+1):
            p = line.interpolate(s)
            a, b = line.interpolate(s-1), line.interpolate(s+1)
            cross = sh.LineString([p, (p.x-(b.y-a.y)*side*20, p.y+(b.x-a.x)*side*20)])
            distances = sh.distance(p, sh.points(sh.get_coordinates(shape.intersection(cross))))
            if len(distances):
                profile.extend([round(distances.min()*10), round(distances.max()*10)])
            else:
                profile.extend([0, 0])
        yield [*xy(middle), side, round(end-start, 1), profile]


def build():
    line = centreline()
    data = {'signposts': plates(line), 'shelters': list(shelters()), 'bays': list(bus_bays(line))}
    with (WORLD / 'signs.js').open('w') as out:
        out.write('// Statens vegvesen, NVDB (NLOD). Fv6072 and Fv64, Averøy. Generated by tools/nvdb_signs.py.\n')
        for key, values in data.items():
            out.write(f'export const {key} = [\n')
            for row in values:
                out.write(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + ',\n')
            out.write('];\n')
    counts = Counter(f.partition('|')[0] for _, _, a, b in data['signposts'] for f in a+b)
    print('NVDB:', {key: len(items) for key, items in data.items()}, 'faces:', dict(counts))
