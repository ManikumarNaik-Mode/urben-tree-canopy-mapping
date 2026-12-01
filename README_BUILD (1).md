# Urban Tree Canopy Mapping & Green Cover Analyzer: Build Guide

**Problem Statement No. 77.** This README is a step-by-step guide to building the website.

**What you are building:** a web app that reads vegetation data (NDVI) for city zones, clusters the zones into High / Medium / Low green cover with K-Means, flags low-cover zones for afforestation assessment, and shows maps, charts, and recommendations on a dashboard. The backend must be written with OOP.

---

## 1. Analysis of the Requirements

| Requirement (from problem statement) | What it means in the build |
|---|---|
| Collect GIS / satellite vegetation data | A data loader for NDVI per zone (CSV + GeoJSON zone boundaries) |
| Analyze tree canopy density | Compute canopy % and mean NDVI per zone; compare zones |
| Clustering (K-Means) | scikit-learn K-Means on zone features; map clusters to High / Medium / Low |
| Identify afforestation areas | Flag Low-cluster zones as priority; rank by lowest canopy |
| Recommendation system | Rule-based text per category (plant / expand / protect) |
| OOP | Classes: `CityZone`, `CanopyAnalyzer`, `ClusteringModel`, `PlantingRecommender` |
| Web dashboard | Flask backend + HTML page with map, charts, table |
| Support urban planning | Priority list, summary stats, CSV export |

## 2. Chosen Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Backend | Python 3.9+, **Flask** | Simple, good for OOP + JSON APIs |
| Data / ML | pandas, NumPy, scikit-learn | K-Means, scaling, silhouette score |
| Geo data | GeoJSON (plain `json`; GeoPandas optional) | Zone boundaries without heavy GIS installs |
| Frontend | HTML, CSS, JavaScript | No build step needed |
| Map | **Leaflet.js** (CDN) | Colored zone polygons (choropleth) |
| Charts | **Chart.js** (CDN) | Bar / pie / scatter charts |

> If you want the fastest possible build, you can replace Flask + HTML with a single Streamlit file. The class design below stays the same.

## 3. Project Structure

```
tree-canopy-analyzer/
├── app.py                      # Flask app and API routes
├── requirements.txt
├── data/
│   ├── zones.geojson           # Zone boundaries (polygons)
│   └── vegetation.csv          # NDVI and canopy data per zone
├── models/
│   ├── city_zone.py            # CityZone
│   ├── canopy_analyzer.py      # CanopyAnalyzer
│   ├── clustering_model.py     # ClusteringModel
│   └── planting_recommender.py # PlantingRecommender
├── services/
│   └── data_loader.py          # Reads CSV/GeoJSON into CityZone objects
├── templates/
│   └── index.html              # Dashboard page
├── static/
│   ├── css/style.css
│   └── js/dashboard.js
└── tests/
    └── test_models.py
```

## 4. Data Format

**`data/vegetation.csv`**

| zone_id | zone_name | mean_ndvi | canopy_percent | area_km2 | population |
|---|---|---|---|---|---|
| Z01 | Central | 0.18 | 12.5 | 8.4 | 120000 |
| Z02 | Riverside | 0.52 | 41.0 | 11.2 | 60000 |

**`data/zones.geojson`:** one feature per zone, with `properties.zone_id` matching the CSV.

**Where to get real data:** compute NDVI from Sentinel-2 (bands B8 and B4) or Landsat, then average it per zone. Use the city's official ward or zone boundaries. For development, generate about 15 to 25 synthetic zones with a script so you can build the whole app before real data is ready.

## 5. Class Design (OOP)

```python
# models/city_zone.py
class CityZone:
    def __init__(self, zone_id, name, mean_ndvi, canopy_percent, area_km2, population=0):
        self.zone_id = zone_id
        self.name = name
        self.mean_ndvi = mean_ndvi
        self.canopy_percent = canopy_percent
        self.area_km2 = area_km2
        self.population = population
        self.cluster = None        # numeric cluster id
        self.category = None       # "High" / "Medium" / "Low"
        self.recommendation = None

    def to_dict(self):
        return self.__dict__.copy()
```

```python
# models/canopy_analyzer.py
class CanopyAnalyzer:
    def __init__(self, zones):
        self.zones = zones

    def city_average_canopy(self):
        total_area = sum(z.area_km2 for z in self.zones)
        return sum(z.canopy_percent * z.area_km2 for z in self.zones) / total_area

    def rank_zones(self):
        return sorted(self.zones, key=lambda z: z.canopy_percent)

    def summary(self):
        return {
            "zones": len(self.zones),
            "avg_canopy": round(self.city_average_canopy(), 2),
            "lowest": self.rank_zones()[0].name,
            "highest": self.rank_zones()[-1].name,
        }
```

```python
# models/clustering_model.py
import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler

class ClusteringModel:
    LABELS = ["Low", "Medium", "High"]

    def __init__(self, n_clusters=3, random_state=42):
        self.n_clusters = n_clusters
        self.scaler = StandardScaler()
        self.model = KMeans(n_clusters=n_clusters, n_init=10, random_state=random_state)

    def fit_predict(self, zones):
        X = np.array([[z.mean_ndvi, z.canopy_percent] for z in zones])
        labels = self.model.fit_predict(self.scaler.fit_transform(X))

        # Rank clusters by average canopy so the names are meaningful
        means = {c: X[labels == c, 1].mean() for c in range(self.n_clusters)}
        order = sorted(means, key=means.get)                 # lowest to highest
        name_for = {c: self.LABELS[i] for i, c in enumerate(order)}

        for zone, c in zip(zones, labels):
            zone.cluster = int(c)
            zone.category = name_for[c]
        return zones
```

```python
# models/planting_recommender.py
class PlantingRecommender:
    RULES = {
        "Low":    ("High",   "Consider additional tree planting; assess land availability and soil."),
        "Medium": ("Medium", "Expand and connect existing green spaces; add street trees."),
        "High":   ("Low",    "Protect existing trees and maintain canopy health."),
    }

    def recommend(self, zone):
        priority, text = self.RULES[zone.category]
        zone.recommendation = {"priority": priority, "action": text}
        return zone

    def recommend_all(self, zones):
        return [self.recommend(z) for z in zones]
```

## 6. API Endpoints (Flask)

| Method | Route | Returns |
|---|---|---|
| GET | `/` | Dashboard page |
| GET | `/api/zones` | All zones with category and recommendation (JSON) |
| GET | `/api/summary` | City-wide stats and counts per category |
| GET | `/api/geojson` | Zone polygons with category added to properties |
| GET | `/api/priority` | Low-cover zones ranked for afforestation |
| POST | `/api/recluster` | Re-run K-Means with a chosen `n_clusters` |
| GET | `/api/export` | CSV download of results |

Minimal `app.py` outline:

```python
from flask import Flask, jsonify, render_template, request
from services.data_loader import load_zones
from models.canopy_analyzer import CanopyAnalyzer
from models.clustering_model import ClusteringModel
from models.planting_recommender import PlantingRecommender

app = Flask(__name__)

def run_pipeline(n_clusters=3):
    zones = load_zones("data/vegetation.csv")
    ClusteringModel(n_clusters).fit_predict(zones)
    PlantingRecommender().recommend_all(zones)
    return zones

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/zones")
def zones():
    return jsonify([z.to_dict() for z in run_pipeline()])

@app.route("/api/summary")
def summary():
    return jsonify(CanopyAnalyzer(run_pipeline()).summary())

if __name__ == "__main__":
    app.run(debug=True)
```

## 7. Dashboard Layout

1. **Header:** project title and short description
2. **Summary cards:** total zones, city average canopy %, number of Low-cover zones, number of High-cover zones
3. **Map (Leaflet):** zones colored by category (Low = red, Medium = amber, High = green), with a popup showing NDVI, canopy %, and the recommendation
4. **Charts (Chart.js):**
   - Bar chart: canopy % per zone
   - Pie / doughnut: zones per category
   - Scatter: NDVI vs canopy %, colored by cluster
5. **Priority table:** Low-cover zones sorted by canopy %, with recommended action; sortable and filterable
6. **Controls:** cluster count selector, category filter, "Export CSV" button
7. **Footer:** data sources and a note that results are for assessment, not final planting decisions

## 8. Build Steps

**Phase 1: Setup**
1. Create the folder structure above and a virtual environment.
2. `pip install flask pandas numpy scikit-learn` and save to `requirements.txt`.

**Phase 2: Data**
3. Create `vegetation.csv` and `zones.geojson` (synthetic first, real later).
4. Write `data_loader.py` to turn each CSV row into a `CityZone`.

**Phase 3: Backend logic**
5. Implement the four model classes.
6. Test them in a script or notebook: check that Low / Medium / High look sensible.

**Phase 4: API**
7. Build the Flask routes and check each one in the browser or with `curl`.

**Phase 5: Frontend**
8. Build `index.html` with the layout from Section 7.
9. In `dashboard.js`, `fetch()` the APIs, draw the map and charts, and fill the table.

**Phase 6: Polish**
10. Add the cluster-count control, filters, and CSV export.
11. Make the layout responsive and check colors for accessibility (do not rely on color alone; show the category text too).

**Phase 7: Test and deploy**
12. Add unit tests (see Section 10).
13. Deploy to Render, Railway, or PythonAnywhere (use `gunicorn app:app` as the start command).

## 9. Run Locally

```bash
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
# Open http://127.0.0.1:5000
```

## 10. Testing Checklist

- [ ] `ClusteringModel` assigns every zone a category
- [ ] The cluster with the lowest average canopy is labelled "Low"
- [ ] `PlantingRecommender` returns the right action for each category
- [ ] `CanopyAnalyzer.summary()` matches a hand-calculated example
- [ ] Every API route returns valid JSON with status 200
- [ ] The map colors match the table categories
- [ ] The app handles missing or invalid values in the CSV without crashing
- [ ] The dashboard works on a phone-sized screen

## 11. Tips and Known Limits

- **NDVI is not the same as tree canopy.** Grass and crops also give high NDVI. If you can, add a land-cover or canopy-height layer, or use an NDVI threshold of about 0.4 or higher as a rough tree-cover proxy.
- Check the number of clusters with the **silhouette score** or the elbow method before settling on 3.
- Scale features before K-Means; otherwise canopy % (0 to 100) will dominate NDVI (0 to 1).
- Label clusters by ranking their average canopy, not by cluster number, because K-Means numbers are arbitrary.
- Recommendations are for **further assessment**. Real planting decisions also depend on land ownership, soil, water, and local rules.

## 12. Optional Extensions

- Land-surface-temperature overlay to link low green cover to heat islands
- Time slider to show canopy change over years
- Priority score that also weighs population density
- PDF report export for forestry departments

---

**Expected outcome:** a working website that analyzes vegetation data, groups city zones by green cover, highlights priority areas for afforestation assessment, and shows maps, charts, and recommendations for urban green-space planning.
