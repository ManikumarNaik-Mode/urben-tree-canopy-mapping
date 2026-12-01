class CityZone:
    """
    Represents an urban administrative zone with geospatial vegetation metrics.
    """
    def __init__(self, zone_id, name, mean_ndvi, canopy_percent, area_km2, population=0, lat=None, lon=None):
        self.zone_id = str(zone_id).strip()
        self.name = str(name).strip()
        self.mean_ndvi = float(mean_ndvi)
        self.canopy_percent = float(canopy_percent)
        self.area_km2 = float(area_km2)
        self.population = int(population)
        self.lat = float(lat) if lat is not None else None
        self.lon = float(lon) if lon is not None else None
        self.cluster = None        # Numeric cluster ID (0, 1, ...)
        self.category = None       # "High" / "Medium" / "Low"
        self.recommendation = None # Dict {"priority": ..., "action": ...}

    def to_dict(self):
        """Serializes zone attributes into a JSON-compatible dictionary."""
        data = {
            "zone_id": self.zone_id,
            "name": self.name,
            "mean_ndvi": round(self.mean_ndvi, 3),
            "canopy_percent": round(self.canopy_percent, 2),
            "area_km2": round(self.area_km2, 2),
            "population": self.population,
            "cluster": self.cluster,
            "category": self.category,
            "recommendation": self.recommendation
        }
        if self.lat is not None and self.lon is not None:
            data["lat"] = round(self.lat, 6)
            data["lon"] = round(self.lon, 6)
        return data

    def __repr__(self):
        return f"<CityZone {self.zone_id}: {self.name} ({self.canopy_percent}% canopy, {self.category})>"
