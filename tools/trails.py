"""Averøy footpaths and tracks: © Kartverket, N50 Kartdata and Turrutebasen (CC BY 4.0)."""
import json

import geopandas as gpd
import numpy as np
import requests
import shapely

from nvdb import CACHE, WORLD, local


def _layer(topic, dataset, layer, columns, where):
    archive = CACHE.parent / f'{topic}_1554_Averoy_25832_{dataset}_FGDB.zip'
    if not archive.exists():
        archive.parent.mkdir(parents=True, exist_ok=True)
        url = f'https://nedlasting.geonorge.no/geonorge/{topic}/{dataset}/FGDB/{archive.name}'
        response = requests.get(url, timeout=60)
        response.raise_for_status()
        temp = archive.with_suffix('.part')
        temp.write_bytes(response.content)
        temp.replace(archive)
    db = f'/vsizip/{archive}/{archive.stem}.gdb'
    rows = gpd.read_file(db, layer=layer, columns=columns, where=where)
    if rows.empty:
        raise ValueError(f'No Averøy trails found in {layer}: {where}')
    rows.geometry = shapely.transform(shapely.force_2d(rows.geometry.array), local, interleaved=False)
    return rows.explode(ignore_index=True)


def missing(way, index, tolerance):
    """Keep unmatched branches, not a second path alongside a better survey."""
    # A midpoint test loses whole branches at crossings. Match continuous runs
    # longer than a crossing, joining their cut ends to the preferred line.
    xy = shapely.get_coordinates(way.segmentize(3))
    points = shapely.points(xy)
    near = index.geometries[index.nearest(points)]
    match = shapely.dwithin(points, near, tolerance)
    if match.all():
        return
    if not match.any():
        yield way
        return
    distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    cuts = np.flatnonzero(np.diff(match, prepend=False, append=False)).reshape(-1, 2)
    start = 0
    for a, stop in cuts:
        b = stop-1
        if distance[b]-distance[a] < 2*tolerance:
            continue
        for end in (a, b):
            xy[end] = shapely.shortest_line(points[end], near[end]).coords[-1]
        if a > start:
            yield shapely.LineString(xy[start:a+1])
        start = b
    if start < len(xy)-1:
        yield shapely.LineString(xy[start:]) if start else way


def trails(line, corridor, network):
    # N50 describes the physical way. A marked hiking route can follow several
    # kinds of way, including an ordinary road (BV) or forest road (SB).
    paths = _layer('Basisdata', 'N50Kartdata', 'N50_Samferdsel_senterlinje',
                   ['typeveg', 'rutemerking', 'medium'], "medium = 'T' AND typeveg IN ('sti', 'traktorveg')")
    hikes = _layer('Friluftsliv', 'TurOgFriluftsruter', 'fotrute_senterlinje',
                   ['rutefolger', 'merking'], "rutefolger IN ('ST', 'TR', '') OR rutefolger IS NULL")
    ways, marked = [], []
    for row in paths[paths.intersects(corridor)].itertuples():
        width = 1.6 if row.typeveg == 'sti' else 2.8
        ways.extend((part, width) for part in missing(row.geometry, network, 2.5))
        if row.rutemerking == 'JA':
            marked.append(row.geometry)
    physical = shapely.STRtree([way for way, _ in ways])
    count = len(ways)
    for row in hikes[hikes.intersects(corridor)].itertuples():
        if row.merking == 'JA':
            marked.append(row.geometry)
        for branch in missing(row.geometry, physical, 8):
            width = 2.8 if row.rutefolger == 'TR' else 1.6
            ways.extend((part, width) for part in missing(branch, network, 3))
    print(f'{count} N50 path and track sections; {len(ways)-count} additional walking route sections')
    _waymarks(line, ways, marked)
    return ways


def _waymarks(line, ways, marked):
    # The survey records which trails are marked, not individual post positions.
    # Place sparse blazes beside the matched physical trail, never on the tarmac.
    marks = []
    near = line.buffer(110)
    routes = shapely.STRtree(marked)
    for way, width in ways:
        if not near.intersects(way):
            continue
        for part in shapely.get_parts(way.intersection(near)):
            if part.length < 10:
                continue
            if line.distance(shapely.Point(part.coords[-1])) < line.distance(shapely.Point(part.coords[0])):
                part = part.reverse()
            for s in np.arange(9, part.length, 42):
                p = part.interpolate(s)
                if p.distance(line) < 7 or not routes.query(p, predicate='dwithin', distance=6).size:
                    continue
                if any(np.hypot(p.x-x, p.y-z) < 30 for x, z in marks):
                    continue
                tangent = np.subtract(part.interpolate(s+1).coords[0], part.interpolate(s-1).coords[0])
                dx, dz = tangent * ((width/2+.8) / np.linalg.norm(tangent))
                marks.append([round(p.x-dz, 2), round(p.y+dx, 2)])
    (WORLD/'trails.js').write_text(
        '// © Kartverket N50 Kartdata and Turrutebasen (CC BY 4.0). Illustrative waymarks on marked trails.\n'
        f'export const trailMarks = {json.dumps(marks, separators=(",", ":"))};\n')
