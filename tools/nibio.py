"""Open SR16R and AR50 classifications for the Averøy world. Kilde: NIBIO.

NLOD 1.0: https://data.norge.no/nlod/no/1.0
NIBIO Atom feeds (Møre og Romsdal, EPSG:25832):
https://kartkatalog.nibio.no/api/atom/5de45872-f534-4e97-840e-3cfd8db04398
https://kartkatalog.nibio.no/api/atom/4bc2d1e0-f693-4bf2-820d-c11830d849a3
"""
from math import ceil
from pathlib import Path

import geopandas as gpd
import rasterio
import requests
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.windows import Window


_BOUNDS = (415000, 6980000, 440000, 7005000)
_BASE = 'https://kart8.nibio.no/uttak_Download/'
_SR16 = _BASE + 'sr16raster/15_25832_sr16_RASTER.zip'
_AR50 = _BASE + 'ar50/15_25832_ar50_gdb.zip'


def _save(path, data, transform, source, legend):
    part = path.with_suffix('.part')
    with rasterio.open(part, 'w', driver='GTiff', width=data.shape[1], height=data.shape[0],
                       count=1, dtype='uint8', crs='EPSG:25832', transform=transform,
                       nodata=0, tiled=True, compress='deflate') as dst:
        dst.write(data, 1)
        dst.set_band_description(1, legend)
        dst.update_tags(attribution='Kilde: NIBIO', license='NLOD 1.0', source=source)
    part.replace(path)


def _species(path):
    # GDAL range-reads just the species member of the 1 GB county ZIP. Round
    # outwards on the native 16 m grid so we never resample species codes.
    with rasterio.open(f'/vsizip//vsicurl/{_SR16}/sr16_15_SRRTRESLAG.tif') as src:
        west, south, east, north = _BOUNDS
        top, left = src.index(west, north)
        bottom, right = src.index(east, south, op=ceil)
        window = Window.from_slices((top, bottom), (left, right))
        species = src.read(1, window=window, masked=True).filled(0)
        _save(path, species, src.window_transform(window), _SR16,
              'SRRTRESLAG: 1 spruce, 2 pine, 3 deciduous')


def _land(path):
    archive = path.parent / Path(_AR50).name
    if not archive.exists():
        part = archive.with_suffix('.part')
        with requests.get(_AR50, stream=True, timeout=60) as response:
            response.raise_for_status()
            with part.open('wb') as out:
                for chunk in response.iter_content(1024 * 1024):
                    out.write(chunk)
        part.replace(archive)

    # AR50 arealtype: forest, agriculture, built-up/transport, open land, bog.
    # Leave both sea and freshwater unset; OSM supplies the water mask.
    classes = {30: 1, 20: 2, 10: 3, 50: 3, 60: 3}
    areas = gpd.read_file(archive, layer='ar50', columns=['arealtype'], bbox=_BOUNDS,
                          where=f'arealtype IN {tuple(classes)}')
    polygons = areas.geometry.make_valid(method='structure', keep_collapsed=False)
    west, south, east, north = _BOUNDS
    step = 5
    transform = from_origin(west, north, step, step)
    data = rasterize(zip(polygons, areas.arealtype.map(classes)),
                     out_shape=((north - south) // step, (east - west) // step),
                     transform=transform, dtype='uint8')
    _save(path, data, transform, _AR50, 'AR50: 1 forest, 2 farmland, 3 other land')


def land_maps(cache: Path) -> tuple[Path, Path]:
    """Return cached (species, land) GeoTIFFs; zero means unmapped in either.

    Cover the whole world rather than just the current route, including
    adjacent municipalities visible across the water. Sample with nearest neighbour.
    """
    cache.mkdir(parents=True, exist_ok=True)
    species = cache / 'sr16-species.tif'
    land = cache / 'ar50-land.tif'
    if not species.exists():
        _species(species)
    if not land.exists():
        _land(land)
    return species, land
