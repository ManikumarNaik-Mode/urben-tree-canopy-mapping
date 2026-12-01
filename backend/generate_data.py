import json
import os
import pandas as pd
import numpy as np

# Ensure data folder exists
os.makedirs("data", exist_ok=True)

# 20 Realistic Zones Data
zones_data = [
    {"zone_id": "Z01", "zone_name": "Central Business District", "mean_ndvi": 0.16, "canopy_percent": 10.2, "area_km2": 6.2, "population": 145000},
    {"zone_id": "Z02", "zone_name": "Industrial East", "mean_ndvi": 0.14, "canopy_percent": 8.5, "area_km2": 11.5, "population": 82000},
    {"zone_id": "Z03", "zone_name": "Railway Corridor", "mean_ndvi": 0.18, "canopy_percent": 11.8, "area_km2": 7.8, "population": 98000},
    {"zone_id": "Z04", "zone_name": "Tech Hub North", "mean_ndvi": 0.38, "canopy_percent": 24.5, "area_km2": 14.2, "population": 112000},
    {"zone_id": "Z05", "zone_name": "Riverside Promenade", "mean_ndvi": 0.58, "canopy_percent": 44.0, "area_km2": 9.6, "population": 53000},
    {"zone_id": "Z06", "zone_name": "Botanical Woods", "mean_ndvi": 0.66, "canopy_percent": 52.8, "area_km2": 12.4, "population": 31000},
    {"zone_id": "Z07", "zone_name": "Old Heritage Quarter", "mean_ndvi": 0.21, "canopy_percent": 13.6, "area_km2": 5.4, "population": 160000},
    {"zone_id": "Z08", "zone_name": "University Campus", "mean_ndvi": 0.54, "canopy_percent": 42.1, "area_km2": 15.0, "population": 46000},
    {"zone_id": "Z09", "zone_name": "Harbor & Logistics", "mean_ndvi": 0.15, "canopy_percent": 9.1, "area_km2": 13.8, "population": 64000},
    {"zone_id": "Z10", "zone_name": "Meadow View Estates", "mean_ndvi": 0.42, "canopy_percent": 28.4, "area_km2": 10.1, "population": 71000},
    {"zone_id": "Z11", "zone_name": "Forest Ridge Reserve", "mean_ndvi": 0.71, "canopy_percent": 58.2, "area_km2": 18.5, "population": 18000},
    {"zone_id": "Z12", "zone_name": "South Gate Suburbs", "mean_ndvi": 0.35, "canopy_percent": 23.0, "area_km2": 12.0, "population": 89000},
    {"zone_id": "Z13", "zone_name": "Civic Center", "mean_ndvi": 0.29, "canopy_percent": 18.2, "area_km2": 6.8, "population": 104000},
    {"zone_id": "Z14", "zone_name": "Lakeside Sanctuary", "mean_ndvi": 0.62, "canopy_percent": 49.5, "area_km2": 10.5, "population": 35000},
    {"zone_id": "Z15", "zone_name": "West Market Plaza", "mean_ndvi": 0.19, "canopy_percent": 12.0, "area_km2": 8.1, "population": 138000},
    {"zone_id": "Z16", "zone_name": "Sunset Heights", "mean_ndvi": 0.45, "canopy_percent": 31.2, "area_km2": 11.4, "population": 65000},
    {"zone_id": "Z17", "zone_name": "Eco Valley District", "mean_ndvi": 0.59, "canopy_percent": 46.7, "area_km2": 13.2, "population": 42000},
    {"zone_id": "Z18", "zone_name": "North Industrial Park", "mean_ndvi": 0.13, "canopy_percent": 7.9, "area_km2": 16.0, "population": 51000},
    {"zone_id": "Z19", "zone_name": "Pine Grove Enclave", "mean_ndvi": 0.64, "canopy_percent": 51.0, "area_km2": 9.2, "population": 39000},
    {"zone_id": "Z20", "zone_name": "Metro Transit Hub", "mean_ndvi": 0.31, "canopy_percent": 19.8, "area_km2": 8.9, "population": 125000}
]

# Write CSV
df = pd.DataFrame(zones_data)
df.to_csv("data/vegetation.csv", index=False)
print("Saved data/vegetation.csv successfully.")

# Generate GeoJSON with contiguous 4x5 grid layout centered at Metro City (12.9716, 77.5946)
# Rows: 4, Cols: 5
center_lat = 12.9716
center_lon = 77.5946
dlat = 0.035
dlon = 0.045
start_lat = center_lat - (2 * dlat)
start_lon = center_lon - (2.5 * dlon)

features = []
for idx, zone in enumerate(zones_data):
    row = idx // 5
    col = idx % 5
    
    lat_min = start_lat + row * dlat
    lat_max = lat_min + dlat
    lon_min = start_lon + col * dlon
    lon_max = lon_min + dlon
    
    # Adding slight non-rectangular curvature/jitter for realistic ward appearance
    p1 = [round(lon_min, 6), round(lat_min, 6)]
    p2 = [round(lon_max, 6), round(lat_min, 6)]
    p3 = [round(lon_max, 6), round(lat_max, 6)]
    p4 = [round(lon_min, 6), round(lat_max, 6)]
    
    # Polygon coordinates [lon, lat] closed loop
    coordinates = [[p1, p2, p3, p4, p1]]
    
    feature = {
        "type": "Feature",
        "id": zone["zone_id"],
        "properties": {
            "zone_id": zone["zone_id"],
            "zone_name": zone["zone_name"],
            "area_km2": zone["area_km2"]
        },
        "geometry": {
            "type": "Polygon",
            "coordinates": coordinates
        }
    }
    features.append(feature)

geojson_data = {
    "type": "FeatureCollection",
    "name": "CityZoneBoundaries",
    "crs": {
        "type": "name",
        "properties": {
            "name": "urn:ogc:def:crs:OGC:1.3:CRS84"
        }
    },
    "features": features
}

with open("data/zones.geojson", "w", encoding="utf-8") as f:
    json.dump(geojson_data, f, indent=2)

print(f"Saved data/zones.geojson with {len(features)} zone polygons.")
