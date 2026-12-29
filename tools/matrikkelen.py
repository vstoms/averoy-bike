"""Averøy building uses from © Kartverket, Matrikkelen – Bygningspunkt (CC BY 4.0)."""
from collections import Counter

import geopandas as gpd
import numpy as np
import requests
import shapely

from nvdb import local


# Matrikkelen – Bygningspunkt 20211101, §§5.1.2.8–9. Group by appearance,
# not ownership: e.g. 113 is the farmhouse, 241 the livestock/storage building.
# 181 and 182 include both garages and annexes; 183 is specifically a naust.
_USES = {
    'house': (111, 112, 121, 122, 131, 133, 135, 136, 193, 199),
    'farm': (113, 123, 124),
    'apartments': (141, 142, 143, 144, 145, 146, 151, 152, 159),
    'cabin': (161, 162, 163, 171, 172, 524),
    'outbuilding': (181, 182),
    'boathouse': (183, 245),
    'barn': (241, 249),
    'greenhouse': (243,),
    'industrial': (211, 212, 214, 216, 219, 231, 232, 239, 244, 248, 415, 439),
    'commercial': (311, 312, 313, 319, 321, 322, 323, 329, 511, 519, 522, 529, 531, 533),
    'civic': (611, 612, 613, 614, 615, 616, 619, 641, 642, 651, 654, 659, 662, 663, 669,
              672, 721, 722, 731, 732, 739),
}
_TYPE = {code: use for use, codes in _USES.items() for code in codes}


def _points(cache):
    archive = cache / 'Basisdata_1554_Averoy_25832_MatrikkelenBygning_FGDB.zip'
    if not archive.exists():
        cache.mkdir(parents=True, exist_ok=True)
        url = f'https://nedlasting.geonorge.no/geonorge/Basisdata/MatrikkelenBygning/FGDB/{archive.name}'
        response = requests.get(url, timeout=60)
        response.raise_for_status()
        part = archive.with_suffix('.part')
        part.write_bytes(response.content)
        part.replace(archive)
    # In use, completed, temporary occupancy or exempt. Not permits (RA, IG),
    # notifications (MT) or approved demolitions (GR). Read no identifiers.
    db = f'/vsizip/{archive}/{archive.stem}.gdb'
    return gpd.read_file(db, layer='bygning', columns=['bygningstype', 'bygningsstatus'],
                         where="bygningsstatus IN ('TB','FA','MB','MF','FS','IP')")


def classify(houses, cache):
    rows = _points(cache)
    points = shapely.transform(rows.geometry.array, local, interleaved=False)
    footprints = [shapely.Polygon(h[8]) for h in houses]
    building, point = shapely.STRtree(points).query(footprints, predicate='contains')
    # Reject shared points and multi-building outlines, even if only one of the
    # points has a known type. Never borrow a neighbour's garage or boathouse.
    unique = (np.bincount(building)[building] == 1) & (np.bincount(point)[point] == 1)
    codes = rows.bygningstype.to_numpy()
    counts = Counter()
    for house in houses:
        del house[9:]  # A previous run's optional class; retain the OSM kind at 5.
    for i, j in zip(building[unique], point[unique]):
        use = _TYPE.get(codes[j])
        if use and houses[i][5] not in ('church', 'stave'):
            houses[i].append(use)
            counts[use] += 1
    if not counts:
        raise ValueError('No Matrikkelen building points matched the OSM footprints')
    print(f'Matrikkelen: {counts.total()}/{len(houses)} footprints classified', dict(counts))
