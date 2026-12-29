"""Statens vegvesen NVDB Les v4, Averøy (1554), NLOD. Native geometry in UTM 32N."""
import json
from pathlib import Path

import networkx as nx
import numpy as np
from pyproj import Transformer
import requests
import shapely
from shapely import LineString, Point
from shapely.ops import substring

WORLD = Path(__file__).resolve().parents[2] / 'aaveroya-ride/Averoya'
CACHE = Path.home() / '.cache/averoy-gis/averoy_world/nvdb'
BASE = 'https://nvdbapiles.atlas.vegvesen.no/'
UTM = Transformer.from_crs(4326, 25832, always_xy=True)
LON_SCALE = 111320 * np.cos(np.radians(63))


def local(e, n):
    lon, lat = UTM.transform(e, n, direction='INVERSE')
    return (lon-7.55)*LON_SCALE, (63-lat)*110574


def route():
    text = (WORLD / 'track.js').read_text().split('export const track = ')[1]
    points = np.asarray(json.loads(text.strip(' ;\n')))[:, [0, 2]]
    return LineString(np.vstack((points, points[0])))


def on_route(segment):
    """Fv6072 in full, then Fv64 from Kårvåg to the Bruhagen junction."""
    ref = segment.get('vegsystemreferanse', {})
    road, section = ref.get('vegsystem', {}), ref.get('strekning', {})
    if road.get('vegkategori') != 'F' or section.get('trafikantgruppe') != 'K':
        return False
    if road['nummer'] == 6072:
        return True
    part = section['strekning']
    metre = section.get('fra_meter', section.get('meter'))
    return road['nummer'] == 64 and (part == 14 or (part == 15 and metre < 6968.54))


def centreline():
    """Follow the connected county-road links, not the nearest spur at junctions."""
    roads = {6072: nx.Graph(), 64: nx.Graph()}
    for obj in objects('network'):
        ref = obj.get('vegsystemreferanse', {})
        system = ref.get('vegsystem', {})
        number = system.get('nummer')
        if number not in roads or system.get('vegkategori') != 'F':
            continue
        if ref.get('strekning', {}).get('trafikantgruppe') != 'K' or obj['type'].startswith('DETALJERT'):
            continue
        line = shapely.force_2d(shapely.from_wkt(obj['geometri']['wkt']))
        line = shapely.transform(line, local, interleaved=False)
        roads[number].add_edge(obj['startnode'], obj['sluttnode'], start=obj['startnode'],
                               line=line, weight=line.length)

    # The two roads meet at Bruhagen and Kårvåg. Leave Bruhagen on Fv6072.
    start = Point(route().coords[0])
    def junction_distance(node):
        edge = next(iter(roads[6072][node].values()))
        return start.distance(Point(edge['line'].coords[0 if edge['start'] == node else -1]))

    first, second = sorted(set(roads[6072]) & set(roads[64]), key=junction_distance)
    parts = []
    for graph, a, b in [(roads[6072], first, second), (roads[64], second, first)]:
        path = nx.shortest_path(graph, a, b, weight='weight')
        for u, v in zip(path, path[1:]):
            edge = graph[u][v]
            parts.append(edge['line'] if edge['start'] == u else edge['line'].reverse())
    loop = shapely.line_merge(shapely.MultiLineString(parts), directed=True)
    if not isinstance(loop, LineString) or not loop.is_ring:
        raise ValueError('NVDB county roads do not form a single closed loop')
    at = loop.project(start)
    return LineString([*substring(loop, at, loop.length).coords, *list(substring(loop, 0, at).coords)[1:]])


def objects(kind):
    """Return a complete cached municipal layer. Use 'network' for segmented links."""
    path = CACHE / f'{kind}.json'
    if path.exists():
        return json.loads(path.read_bytes())
    CACHE.mkdir(parents=True, exist_ok=True)
    params = dict(kommune=1554, srid=5972, antall=500)
    if kind == 'network':
        endpoint = 'vegnett/api/v4/veglenkesekvenser/segmentert'
    else:
        endpoint = f'vegobjekter/api/v4/vegobjekter/{kind}'
        params['inkluder'] = 'egenskaper,geometri,lokasjon,vegsegmenter'
    rows = []
    with requests.Session() as session:
        session.headers['X-Client'] = 'AveroyaRide offline map compiler'
        while True:
            response = session.get(BASE + endpoint, params=params, timeout=60)
            response.raise_for_status()
            page = response.json()
            rows.extend(page['objekter'])
            meta = page['metadata']
            if not meta.get('neste') or meta['returnert'] < meta['sidestørrelse']:
                break
            params['start'] = meta['neste']['start']
    temp = path.with_suffix('.part')
    temp.write_text(json.dumps(rows, ensure_ascii=False, separators=(',', ':')))
    temp.replace(path)
    return rows
