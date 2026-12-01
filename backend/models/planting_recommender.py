class PlantingRecommender:
    """
    Expert rule engine that maps vegetation clusters to prioritized urban forestry interventions.
    """
    RULES = {
        "Very Low": {
            "priority": "Critical",
            "action": "Urgent afforestation needed. High heat-island vulnerability. Prioritize vacant lots, street corridors, and schoolyards."
        },
        "Low": {
            "priority": "High",
            "action": "Consider intensive tree planting; assess land availability, soil quality, and native species suitability."
        },
        "Medium": {
            "priority": "Medium",
            "action": "Expand and connect existing green spaces; add street tree canopies, pocket parks, and permeable green buffers."
        },
        "Moderate": {
            "priority": "Medium",
            "action": "Expand and connect existing green spaces; add street tree canopies, pocket parks, and permeable green buffers."
        },
        "High": {
            "priority": "Low",
            "action": "Protect existing mature trees, enforce conservation bylaws, and monitor canopy health against pests/drought."
        },
        "Dense": {
            "priority": "Low",
            "action": "Maintain ecological reserve status, establish green corridors to neighboring zones, and prevent illegal felling."
        }
    }

    DEFAULT_RULE = {
        "priority": "Medium",
        "action": "Conduct site inspection to determine optimal green cover intervention."
    }

    def recommend(self, zone):
        """Assigns priority and actionable recommendation text to a CityZone instance."""
        rule = self.RULES.get(zone.category, self.DEFAULT_RULE)
        zone.recommendation = {
            "priority": rule["priority"],
            "action": rule["action"]
        }
        return zone

    def recommend_all(self, zones):
        """Applies recommendations to a list of CityZone instances."""
        return [self.recommend(z) for z in zones]
