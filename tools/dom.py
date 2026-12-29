"""Kartverket NHM DOM 1 (CC BY 4.0), absolute surface heights in metres."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256

import numpy as np
import rasterio
import requests
import shapely
from rasterio.transform import from_origin
from rasterio.windows import Window
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


SERVICE = 'https://hoydedata.no/arcgis/rest/services/NHM_DOM_25832/ImageServer'
TILE = 1024
NODATA = -9999.0


def _fetch(session, folder, x, y):
    path = folder / f'{x}-{y}.tif'
    if path.exists():
        return path
    bbox = (x, y, x + TILE, y + TILE)
    params = dict(bbox=','.join(map(str, bbox)), bboxSR=25832, imageSR=25832,
                  size=f'{TILE},{TILE}', format='tiff', pixelType='F32',
                  compression='LZ77', interpolation='RSP_NearestNeighbor', f='image')
    temp = path.with_suffix('.part')
    with session.get(SERVICE + '/exportImage', params=params, stream=True, timeout=(15, 45)) as r:
        r.raise_for_status()
        with temp.open('wb') as out:
            for chunk in r.iter_content(1024 * 1024):
                out.write(chunk)
    with rasterio.open(temp) as src:
        if (src.crs != 'EPSG:25832' or src.bounds != bbox or
                src.shape != (TILE, TILE) or src.dtypes != ('float32',)):
            raise ValueError(f'Unexpected Kartverket DOM tile: {src.profile}, {src.bounds}')
    temp.replace(path)
    return path


def surface_model(cache, xy):
    """Return a cached 1 m GeoTIFF for the closed EPSG:25832 ride plus 650 m."""
    route = shapely.LinearRing(xy)
    with rasterio.open(cache / 'terrain.tif') as dtm:
        west, south, east, north = map(int, dtm.bounds)
        if dtm.crs != 'EPSG:25832' or dtm.transform != from_origin(west, north, 1, 1):
            raise ValueError('Expected a metre-aligned EPSG:25832 terrain.tif')
    if not shapely.box(west + 650, south + 650, east - 650, north - 650).covers(route):
        raise ValueError('Ride corridor extends beyond terrain.tif')

    # Distance to whole segments, not just the sampled Garmin points.
    tiles = [(x, y) for y in range(south, north, TILE) for x in range(west, east, TILE)
             if route.dwithin(shapely.box(x, y, x + TILE, y + TILE), 650)]
    key = sha256(str(tiles).encode()).hexdigest()[:16]
    output = cache / f'dom-{TILE}-{key}.tif'
    if output.exists():
        return output

    folder = cache / f'dom-{TILE}'
    folder.mkdir(exist_ok=True)
    xs, ys = zip(*tiles)
    left, top = min(xs), max(ys) + TILE
    temp = output.with_suffix('.part')
    with requests.Session() as session, ThreadPoolExecutor(max_workers=3) as pool:
        session.headers['User-Agent'] = 'Golden-Hour-Ride/1.0 (Averoya scenery)'
        session.mount('https://', HTTPAdapter(max_retries=Retry(
            total=3, backoff_factor=1, status_forcelist=(429, 502, 503, 504))))
        pending = [pool.submit(_fetch, session, folder, x, y) for x, y in tiles]
        # Unwritten blocks in a sparse GeoTIFF read back as the declared nodata.
        with rasterio.open(temp, 'w', driver='GTiff', crs='EPSG:25832', count=1,
                           transform=from_origin(left, top, 1, 1), dtype='float32',
                           width=max(xs) + TILE - left, height=top - min(ys), nodata=NODATA,
                           tiled=True, sparse_ok=True, compress='deflate', predictor=3,
                           num_threads=2) as dst:
            dst.update_tags(source=SERVICE, attribution='Kartverket NHM DOM 1 (CC BY 4.0)')
            for (x, y), future in zip(tiles, pending):
                with rasterio.open(future.result()) as src:
                    z = src.read(1, masked=True).filled(NODATA)
                # The service can emit untagged float sentinels. Keep real negative
                # water heights inside its published DOM elevation range.
                z[~np.isfinite(z) | (z < -70) | (z > 2469)] = NODATA
                dst.write(z, 1, window=Window(x - left, top - y - TILE, TILE, TILE))
    temp.replace(output)
    return output
