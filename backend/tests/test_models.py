import unittest
import json
import os
import sys

# Ensure backend root is in sys.path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from models.city_zone import CityZone
from models.canopy_analyzer import CanopyAnalyzer
from models.clustering_model import ClusteringModel
from models.planting_recommender import PlantingRecommender
from services.data_loader import load_zones, get_enriched_geojson
from app import app

class TestUrbanTreeCanopyApp(unittest.TestCase):
    def setUp(self):
        self.sample_zones = [
            CityZone("Z01", "Zone A", 0.15, 10.0, 5.0, 100000),
            CityZone("Z02", "Zone B", 0.40, 25.0, 10.0, 50000),
            CityZone("Z03", "Zone C", 0.65, 50.0, 15.0, 20000),
        ]
        self.client = app.test_client()

    def test_city_zone_initialization(self):
        zone = self.sample_zones[0]
        self.assertEqual(zone.zone_id, "Z01")
        self.assertEqual(zone.name, "Zone A")
        self.assertEqual(zone.mean_ndvi, 0.15)
        self.assertEqual(zone.canopy_percent, 10.0)
        self.assertEqual(zone.area_km2, 5.0)
        self.assertEqual(zone.population, 100000)
        d = zone.to_dict()
        self.assertIn("zone_id", d)
        self.assertIn("canopy_percent", d)

    def test_canopy_analyzer_calculations(self):
        analyzer = CanopyAnalyzer(self.sample_zones)
        expected_weighted = 35.0
        self.assertAlmostEqual(analyzer.city_average_canopy(), expected_weighted, places=2)

        summary = analyzer.summary()
        self.assertEqual(summary["zones"], 3)
        self.assertEqual(summary["lowest"], "Zone A")
        self.assertEqual(summary["highest"], "Zone C")
        self.assertEqual(summary["total_population"], 170000)
        self.assertAlmostEqual(summary["avg_canopy"], 35.0, places=2)

    def test_clustering_model_ordering(self):
        model = ClusteringModel(n_clusters=3, random_state=42)
        clustered = model.fit_predict(self.sample_zones)

        for z in clustered:
            self.assertIsNotNone(z.cluster)
            self.assertIn(z.category, ["Low", "Medium", "High"])

        lowest_zone = min(clustered, key=lambda z: z.canopy_percent)
        highest_zone = max(clustered, key=lambda z: z.canopy_percent)
        self.assertEqual(lowest_zone.category, "Low")
        self.assertEqual(highest_zone.category, "High")

    def test_planting_recommender(self):
        recommender = PlantingRecommender()
        self.sample_zones[0].category = "Low"
        self.sample_zones[1].category = "Medium"
        self.sample_zones[2].category = "High"

        recommender.recommend_all(self.sample_zones)

        self.assertEqual(self.sample_zones[0].recommendation["priority"], "High")
        self.assertIn("planting", self.sample_zones[0].recommendation["action"].lower())

        self.assertEqual(self.sample_zones[1].recommendation["priority"], "Medium")
        self.assertIn("expand", self.sample_zones[1].recommendation["action"].lower())

        self.assertEqual(self.sample_zones[2].recommendation["priority"], "Low")
        self.assertIn("protect", self.sample_zones[2].recommendation["action"].lower())

    def test_data_loader_resilience(self):
        csv_path = os.path.join(BASE_DIR, "data", "vegetation.csv")
        zones = load_zones(csv_path)
        self.assertEqual(len(zones), 20)
        self.assertTrue(all(isinstance(z, CityZone) for z in zones))

        geojson_path = os.path.join(BASE_DIR, "data", "zones.geojson")
        enriched = get_enriched_geojson(geojson_path, zones)
        self.assertEqual(len(enriched["features"]), 20)
        self.assertIn("mean_ndvi", enriched["features"][0]["properties"])

    def test_api_routes(self):
        # 1. GET / & GET /api
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        res_api = self.client.get("/api")
        self.assertEqual(res_api.status_code, 200)
        data = res_api.get_json()
        self.assertEqual(data["status"], "online")

        # 2. GET /api/zones
        res = self.client.get("/api/zones")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "success")
        self.assertEqual(len(data["zones"]), 20)

        # 3. GET /api/summary
        res = self.client.get("/api/summary")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "success")
        self.assertIn("avg_canopy", data["summary"])

        # 4. GET /api/geojson
        res = self.client.get("/api/geojson")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["type"], "FeatureCollection")

        # 5. GET /api/priority
        res = self.client.get("/api/priority")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "success")
        self.assertGreater(data["count"], 0)

        # 6. POST /api/recluster
        res = self.client.post("/api/recluster", json={"n_clusters": 4})
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["n_clusters"], 4)

        # 7. GET /api/export
        res = self.client.get("/api/export")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"Zone ID,Zone Name", res.data)

    def test_flexible_csv_import_and_dynamic_geojson(self):
        import io
        # 1. Partial columns (only city/ward + tree_cover%) with semicolon delimiter
        csv_partial = b"ward_name;tree_cover;hectares\nGreen Park;45.2%;320\nOld Town;9.5%;180\nTech Zone;22.0%;500\n"
        res = self.client.post(
            "/api/import",
            data={"file": (io.BytesIO(csv_partial), "partial_city.csv")},
            content_type="multipart/form-data",
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "success")
        self.assertEqual(len(data["zones"]), 3)

        # Verify dynamic GeoJSON generates features matching custom zones
        geo_res = self.client.get("/api/geojson")
        self.assertEqual(geo_res.status_code, 200)
        geo = geo_res.get_json()
        self.assertEqual(len(geo["features"]), 3)

        # 2. Arbitrary numeric CSV (no standard NDVI/canopy columns, like a generic test.csv)
        csv_generic = b"locality,tree_count,leaf_index\nAlpha,120,2.1\nBeta,450,4.8\nGamma,80,1.4\nDelta,310,3.5\n"
        res2 = self.client.post(
            "/api/import",
            data={"file": (io.BytesIO(csv_generic), "test.csv")},
            content_type="multipart/form-data",
        )
        self.assertEqual(res2.status_code, 200)
        data2 = res2.get_json()
        self.assertEqual(data2["status"], "success")
        self.assertEqual(len(data2["zones"]), 4)

        # Reset back to default dataset
        self.client.post("/api/reset")

if __name__ == "__main__":
    unittest.main()
