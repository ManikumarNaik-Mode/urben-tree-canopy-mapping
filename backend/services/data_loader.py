import os
import json
import math
import pandas as pd
from models.city_zone import CityZone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CITY_CENTERS = {
    "hyderabad": (17.3850, 78.4867),
    "hyd": (17.3850, 78.4867),
    "mumbai": (19.0760, 72.8777),
    "mum": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "del": (28.6139, 77.2090),
    "chennai": (13.0827, 80.2707),
    "kolkata": (22.5726, 88.3639),
    "pune": (18.5204, 73.8567),
    "ahmedabad": (23.0225, 72.5714),
    "jaipur": (26.9124, 75.7873),
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
}


def resolve_path(rel_path):
    """Resolves path relative to current working directory or backend root."""
    if os.path.isabs(rel_path) and os.path.exists(rel_path):
        return rel_path
    if os.path.exists(rel_path):
        return rel_path
    cand = os.path.join(BASE_DIR, rel_path)
    if os.path.exists(cand):
        return cand
    cand_data = os.path.join(BASE_DIR, "data", os.path.basename(rel_path))
    if os.path.exists(cand_data):
        return cand_data
    return rel_path


def load_zones(csv_path="data/vegetation.csv"):
    """
    Loads zones from CSV and instantiates CityZone objects.
    Handles missing or malformed values gracefully.
    """
    actual_path = resolve_path(csv_path)
    if not os.path.exists(actual_path):
        raise FileNotFoundError(f"Vegetation data file not found at: {csv_path} (resolved: {actual_path})")

    df = pd.read_csv(actual_path)

    # Validate required columns
    required_cols = ["zone_id", "zone_name", "mean_ndvi", "canopy_percent", "area_km2"]
    for col in required_cols:
        if col not in df.columns:
            raise ValueError(f"Missing required column in CSV: {col}")

    # Handle missing or invalid values gracefully
    df["mean_ndvi"] = pd.to_numeric(df["mean_ndvi"], errors="coerce").fillna(0.0)
    df["canopy_percent"] = pd.to_numeric(df["canopy_percent"], errors="coerce").fillna(0.0)
    df["area_km2"] = pd.to_numeric(df["area_km2"], errors="coerce").fillna(1.0)
    if "population" in df.columns:
        df["population"] = pd.to_numeric(df["population"], errors="coerce").fillna(0).astype(int)
    else:
        df["population"] = 0

    zones = []
    for _, row in df.iterrows():
        zone = CityZone(
            zone_id=str(row["zone_id"]),
            name=str(row["zone_name"]),
            mean_ndvi=float(row["mean_ndvi"]),
            canopy_percent=float(row["canopy_percent"]),
            area_km2=float(row["area_km2"]),
            population=int(row["population"])
        )
        zones.append(zone)

    return zones


def load_geojson(geojson_path="data/zones.geojson"):
    """Loads raw GeoJSON polygon data."""
    actual_path = resolve_path(geojson_path)
    if not os.path.exists(actual_path):
        raise FileNotFoundError(f"GeoJSON boundaries file not found at: {geojson_path} (resolved: {actual_path})")

    with open(actual_path, "r", encoding="utf-8") as f:
        return json.load(f)


def _zone_properties(z):
    """Builds GeoJSON feature properties dict from a CityZone object."""
    return {
        "zone_id": z.zone_id,
        "zone_name": z.name,
        "name": z.name,
        "mean_ndvi": round(z.mean_ndvi, 3),
        "canopy_percent": round(z.canopy_percent, 2),
        "area_km2": round(z.area_km2, 2),
        "population": z.population,
        "cluster": z.cluster,
        "category": z.category,
        "recommendation": z.recommendation
    }


def _detect_city_center(zones, source_name=""):
    """Infers map center coordinates from dataset filename or zone names."""
    haystack = f"{source_name} " + " ".join(f"{z.zone_id} {z.name}" for z in zones[:10])
    haystack = haystack.lower()
    for keyword, coords in CITY_CENTERS.items():
        if keyword in haystack:
            return coords
    return (12.9716, 77.5946)


def _generate_dynamic_geojson(zones, source_name=""):
    """
    Generates GeoJSON polygon boundaries for custom uploaded CSV datasets
    so map rendering and Focus zoom work for any city or CSV.
    """
    center_lat, center_lon = _detect_city_center(zones, source_name)
    n = len(zones)
    cols = max(2, math.ceil(math.sqrt(n)))
    rows = max(1, math.ceil(n / cols))
    dlat = 0.032 if n <= 36 else max(0.008, 0.14 / rows)
    dlon = 0.040 if n <= 36 else max(0.010, 0.18 / cols)
    start_lat = center_lat - (rows * dlat) / 2.0
    start_lon = center_lon - (cols * dlon) / 2.0

    features = []
    for idx, z in enumerate(zones):
        if z.lat is not None and z.lon is not None and -90 <= z.lat <= 90 and -180 <= z.lon <= 180:
            half_lat = 0.008
            half_lon = 0.010
            lat_min, lat_max = z.lat - half_lat, z.lat + half_lat
            lon_min, lon_max = z.lon - half_lon, z.lon + half_lon
        else:
            r = idx // cols
            c = idx % cols
            lat_min = start_lat + r * dlat
            lat_max = lat_min + dlat
            lon_min = start_lon + c * dlon
            lon_max = lon_min + dlon

        coords = [[
            [round(lon_min, 6), round(lat_min, 6)],
            [round(lon_max, 6), round(lat_min, 6)],
            [round(lon_max, 6), round(lat_max, 6)],
            [round(lon_min, 6), round(lat_max, 6)],
            [round(lon_min, 6), round(lat_min, 6)],
        ]]
        features.append({
            "type": "Feature",
            "id": z.zone_id,
            "properties": _zone_properties(z),
            "geometry": {
                "type": "Polygon",
                "coordinates": coords
            }
        })

    return {
        "type": "FeatureCollection",
        "name": "DynamicCityZoneBoundaries",
        "features": features
    }


def get_enriched_geojson(geojson_path="data/zones.geojson", zones=None, source_name=""):
    """
    Merges analytical and cluster category metadata into the GeoJSON properties
    for direct Leaflet choropleth rendering. Uses dynamic boundaries whenever
    a custom dataset is loaded or zone IDs do not match zones.geojson.
    """
    geojson_data = load_geojson(geojson_path)
    if not zones:
        return geojson_data

    if source_name and source_name != "Default Dataset":
        return _generate_dynamic_geojson(zones, source_name)

    zone_map = {z.zone_id: z for z in zones}
    matched_count = 0

    for feature in geojson_data.get("features", []):
        z_id = feature.get("properties", {}).get("zone_id")
        if z_id and z_id in zone_map:
            matched_count += 1
            z = zone_map[z_id]
            props = feature.setdefault("properties", {})
            props.update(_zone_properties(z))

    if matched_count == 0:
        return _generate_dynamic_geojson(zones, source_name)

    return geojson_data
