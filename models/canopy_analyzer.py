class CanopyAnalyzer:
    """
    Analyzes urban canopy metrics across city zones.
    """
    def __init__(self, zones):
        self.zones = zones

    def city_average_canopy(self):
        """Calculates area-weighted average canopy percentage."""
        if not self.zones:
            return 0.0
        total_area = sum(z.area_km2 for z in self.zones)
        if total_area == 0:
            return 0.0
        return sum(z.canopy_percent * z.area_km2 for z in self.zones) / total_area

    def simple_average_ndvi(self):
        """Calculates arithmetic mean of NDVI across zones."""
        if not self.zones:
            return 0.0
        return sum(z.mean_ndvi for z in self.zones) / len(self.zones)

    def rank_zones(self, reverse=False):
        """Ranks zones by canopy percentage ascending (or descending if reverse=True)."""
        return sorted(self.zones, key=lambda z: z.canopy_percent, reverse=reverse)

    def get_priority_zones(self):
        """Returns low green cover zones, ranked lowest canopy first."""
        return [z for z in self.rank_zones() if z.category == "Low"]

    def summary(self):
        """Generates an executive summary of urban vegetation."""
        if not self.zones:
            return {
                "zones": 0,
                "avg_canopy": 0.0,
                "avg_ndvi": 0.0,
                "lowest": "N/A",
                "lowest_canopy": 0.0,
                "highest": "N/A",
                "highest_canopy": 0.0,
                "counts": {"Low": 0, "Medium": 0, "High": 0},
                "total_area_km2": 0.0,
                "total_population": 0
            }

        ranked = self.rank_zones()
        counts = {"Low": 0, "Medium": 0, "High": 0}
        for z in self.zones:
            if z.category in counts:
                counts[z.category] += 1
            else:
                counts[z.category] = 1

        return {
            "zones": len(self.zones),
            "avg_canopy": round(self.city_average_canopy(), 2),
            "avg_ndvi": round(self.simple_average_ndvi(), 3),
            "lowest": ranked[0].name,
            "lowest_canopy": round(ranked[0].canopy_percent, 2),
            "highest": ranked[-1].name,
            "highest_canopy": round(ranked[-1].canopy_percent, 2),
            "counts": counts,
            "total_area_km2": round(sum(z.area_km2 for z in self.zones), 2),
            "total_population": sum(z.population for z in self.zones)
        }
