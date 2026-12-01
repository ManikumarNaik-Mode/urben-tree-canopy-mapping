import io
import csv
import os
import sys
import pandas as pd
from flask import Flask, jsonify, request, Response, send_from_directory
from flask_cors import CORS

# Add backend directory to sys.path
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from services.data_loader import load_zones, get_enriched_geojson
from models.city_zone import CityZone
from models.canopy_analyzer import CanopyAnalyzer
from models.clustering_model import ClusteringModel
from models.planting_recommender import PlantingRecommender

app = Flask(__name__)
# Enable Cross-Origin Resource Sharing (CORS) for all frontend origins and routes
CORS(app, resources={r"/*": {"origins": "*"}}, supports_credentials=True)

# Global application and dataset state
ACTIVE_DATA = {
    "zones": None,          # List of active CityZone objects in memory
    "custom_source": None,  # Name of user-imported file if any
    "n_clusters": 3
}

def normalize_column_name(col):
    """Normalizes column names to standard internal keys across diverse datasets."""
    c = str(col).lower().strip().replace("-", "_").replace(" ", "_").replace("%", "percent")
    while "__" in c:
        c = c.replace("__", "_")
    mapping = {
        "id": "zone_id",
        "zone": "zone_id",
        "zoneid": "zone_id",
        "zone_id": "zone_id",
        "ward_id": "zone_id",
        "ward_no": "zone_id",
        "sector_id": "zone_id",
        "objectid": "zone_id",
        "fid": "zone_id",
        "code": "zone_id",
        "s_no": "zone_id",
        "sl_no": "zone_id",
        "name": "zone_name",
        "zonename": "zone_name",
        "zone_name": "zone_name",
        "ward": "zone_name",
        "ward_name": "zone_name",
        "district": "zone_name",
        "city": "zone_name",
        "locality": "zone_name",
        "neighborhood": "zone_name",
        "neighbourhood": "zone_name",
        "location": "zone_name",
        "area_name": "zone_name",
        "region": "zone_name",
        "suburb": "zone_name",
        "site": "zone_name",
        "place": "zone_name",
        "ndvi": "mean_ndvi",
        "mean_ndvi": "mean_ndvi",
        "avg_ndvi": "mean_ndvi",
        "ndvi_mean": "mean_ndvi",
        "ndvi_avg": "mean_ndvi",
        "ndvi_value": "mean_ndvi",
        "ndvi_score": "mean_ndvi",
        "vegetation_index": "mean_ndvi",
        "veg_index": "mean_ndvi",
        "evi": "mean_ndvi",
        "green_index": "mean_ndvi",
        "canopy": "canopy_percent",
        "canopy_percent": "canopy_percent",
        "canopy_pct": "canopy_percent",
        "canopy_cover": "canopy_percent",
        "canopy_coverage": "canopy_percent",
        "tree_canopy": "canopy_percent",
        "green_cover": "canopy_percent",
        "green_cover_percent": "canopy_percent",
        "tree_cover": "canopy_percent",
        "tree_cover_percent": "canopy_percent",
        "tree_cover_pct": "canopy_percent",
        "forest_cover": "canopy_percent",
        "vegetation_cover": "canopy_percent",
        "veg_cover": "canopy_percent",
        "greenery": "canopy_percent",
        "crown_cover": "canopy_percent",
        "area": "area_km2",
        "area_km2": "area_km2",
        "area_sqkm": "area_km2",
        "area_sq_km": "area_km2",
        "sq_km": "area_km2",
        "sqkm": "area_km2",
        "area_ha": "area_ha",
        "hectares": "area_ha",
        "area_m2": "area_m2",
        "population": "population",
        "pop": "population",
        "total_pop": "population",
        "residents": "population",
        "lat": "lat",
        "latitude": "lat",
        "lon": "lon",
        "lng": "lon",
        "long": "lon",
        "longitude": "lon",
    }
    if c in mapping:
        return mapping[c]
    if "ndvi" in c:
        return "mean_ndvi"
    if "canopy" in c or "tree_cover" in c or "green_cover" in c or "forest_cover" in c:
        return "canopy_percent"
    if "zone_name" in c or "ward_name" in c or "neighborhood" in c:
        return "zone_name"
    return c


def _to_numeric(series):
    """Converts strings (including %, commas) safely to numeric floats."""
    cleaned = series.astype(str).str.replace("%", "", regex=False).str.replace(",", "", regex=False).str.strip()
    return pd.to_numeric(cleaned, errors="coerce")


def _decode_csv(raw_bytes):
    """Decodes uploaded CSV bytes with UTF-8-SIG and Latin-1 fallbacks."""
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="replace")


def _parse_flexible_csv(content):
    """Parses CSV supporting comma, semicolon, tab, or pipe delimiters."""
    try:
        df = pd.read_csv(io.StringIO(content), sep=None, engine="python")
        if df.shape[1] >= 1:
            return df
    except Exception:
        pass
    return pd.read_csv(io.StringIO(content))

def run_pipeline(n_clusters=None, reload_default=False):
    """
    Executes the analytical pipeline on the active dataset:
    1. Loads default or imported zones into CityZone domain models.
    2. Runs feature normalization and K-Means unsupervised clustering.
    3. Runs urban forestry rule engine to determine afforestation priorities.
    """
    if n_clusters is None:
        n_clusters = ACTIVE_DATA["n_clusters"]
    else:
        n_clusters = max(2, min(int(n_clusters), 6))
        ACTIVE_DATA["n_clusters"] = n_clusters

    if ACTIVE_DATA["zones"] is None or reload_default:
        csv_path = os.path.join(BASE_DIR, "data", "vegetation.csv")
        ACTIVE_DATA["zones"] = load_zones(csv_path)
        ACTIVE_DATA["custom_source"] = None

    # Clone/ensure clean cluster state before fitting
    zones = ACTIVE_DATA["zones"]
    clustering = ClusteringModel(n_clusters=n_clusters)
    clustering.fit_predict(zones)
    PlantingRecommender().recommend_all(zones)

    return zones, clustering

@app.after_request
def add_cors_headers(response):
    """Ensures permissive CORS headers for separate frontend clients."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type,Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET,PUT,POST,DELETE,OPTIONS"
    return response

FRONTEND_DIR = os.path.join(os.path.dirname(BASE_DIR), "frontend")
if not os.path.exists(FRONTEND_DIR):
    FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")

@app.route("/", methods=["GET"])
def serve_dashboard():
    """Serves the main interactive frontend dashboard."""
    if os.path.exists(os.path.join(FRONTEND_DIR, "index.html")):
        return send_from_directory(FRONTEND_DIR, "index.html")
    return api_root()

@app.route("/api", methods=["GET"])
def api_root():
    """API health check and directory overview."""
    return jsonify({
        "status": "online",
        "service": "Urban Tree Canopy & Green Cover Analyzer API",
        "version": "1.1.0",
        "active_clusters_k": ACTIVE_DATA["n_clusters"],
        "dataset_source": ACTIVE_DATA["custom_source"] or "Default Municipal Dataset (data/vegetation.csv)",
        "endpoints": {
            "POST /api/import": "Import and analyze a custom vegetation CSV dataset",
            "GET /api/template": "Download standard CSV template for importing data",
            "POST /api/reset": "Reset back to default municipal dataset",
            "GET /api/zones": "All analyzed zones with cluster classifications and metrics",
            "GET /api/summary": "City-wide KPIs, averages, and cluster distributions",
            "GET /api/geojson": "Enriched GeoJSON boundary polygons for choropleth mapping",
            "GET /api/priority": "Afforestation candidates ranked by lowest canopy coverage",
            "POST /api/recluster": "Dynamically re-run K-Means with custom cluster counts (k)",
            "GET /api/export": "Download analysis report as a CSV file"
        }
    })

@app.route("/<path:filename>", methods=["GET"])
def serve_static(filename):
    """Serves frontend static assets (css, js, sample_datasets) seamlessly."""
    candidates = [
        os.path.join(FRONTEND_DIR, filename),
        os.path.join(BASE_DIR, filename),
        os.path.join(os.path.dirname(BASE_DIR), filename)
    ]
    for c in candidates:
        if os.path.exists(c) and not os.path.isdir(c):
            return send_from_directory(os.path.dirname(c), os.path.basename(c))
    return jsonify({"error": f"File '{filename}' not found"}), 404


@app.route("/api/import", methods=["POST"])
def import_data():
    """
    Imports and analyzes a user-uploaded CSV file with vegetation metrics.
    Re-clusters the imported data immediately and updates dashboard state.
    """
    if "file" not in request.files:
        return jsonify({
            "status": "error",
            "message": "No file uploaded. Please upload a CSV file with the field name 'file'."
        }), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({
            "status": "error",
            "message": "Empty filename provided."
        }), 400

    if not file.filename.lower().endswith(".csv"):
        return jsonify({
            "status": "error",
            "message": "Invalid file format. Please upload a .csv file."
        }), 400

    try:
        # Decode and parse uploaded CSV flexibly (supports comma, semicolon, tab)
        content = _decode_csv(file.read())
        df = _parse_flexible_csv(content)
        df.dropna(how="all", inplace=True)

        if df.empty or len(df) < 2:
            return jsonify({
                "status": "error",
                "message": "The uploaded CSV file must contain at least 2 valid data rows."
            }), 400

        # Normalize columns while avoiding collisions (keep first mapped column)
        new_cols = []
        seen = set()
        for col in df.columns:
            norm = normalize_column_name(col)
            if norm in seen:
                new_cols.append(f"{norm}_extra_{len(new_cols)}")
            else:
                seen.add(norm)
                new_cols.append(norm)
        df.columns = new_cols

        # Derive area_km2 from hectares or m2 if needed
        if "area_km2" not in df.columns:
            if "area_ha" in df.columns:
                df["area_km2"] = (_to_numeric(df["area_ha"]).fillna(500.0) / 100.0).clip(lower=0.1)
            elif "area_m2" in df.columns:
                df["area_km2"] = (_to_numeric(df["area_m2"]).fillna(5000000.0) / 1_000_000.0).clip(lower=0.1)
            else:
                df["area_km2"] = 5.0
        else:
            df["area_km2"] = _to_numeric(df["area_km2"]).fillna(5.0).clip(lower=0.1)

        if "population" in df.columns:
            df["population"] = _to_numeric(df["population"]).fillna(0).clip(lower=0).astype(int)
        else:
            df["population"] = 0

        # Auto-assign zone_name from first descriptive text column if missing
        if "zone_name" not in df.columns:
            text_cols = [
                c for c in df.columns
                if c not in ("zone_id", "lat", "lon") and df[c].dtype == object
            ]
            if text_cols:
                df["zone_name"] = df[text_cols[0]].fillna("Zone").astype(str)
            elif "zone_id" in df.columns:
                df["zone_name"] = "Zone " + df["zone_id"].astype(str)
            else:
                df["zone_name"] = [f"Zone {i+1:02d}" for i in range(len(df))]

        # Auto-assign zone_id if missing
        if "zone_id" not in df.columns:
            pad = 3 if len(df) >= 100 else 2
            df["zone_id"] = [f"Z{i+1:0{pad}d}" for i in range(len(df))]

        # Handle mean_ndvi & canopy_percent (or infer from available numeric columns)
        has_ndvi = "mean_ndvi" in df.columns
        has_canopy = "canopy_percent" in df.columns
        auto_mapped_note = ""

        if has_ndvi:
            df["mean_ndvi"] = _to_numeric(df["mean_ndvi"]).fillna(0.0)
            if df["mean_ndvi"].max() > 1.5:
                # Rescale 0-100 or 0-255 NDVI values into [0.05, 0.85]
                mn, mx = df["mean_ndvi"].min(), df["mean_ndvi"].max()
                denom = (mx - mn) if mx > mn else 1.0
                df["mean_ndvi"] = 0.05 + ((df["mean_ndvi"] - mn) / denom) * 0.80
            df["mean_ndvi"] = df["mean_ndvi"].clip(-1.0, 1.0)

        if has_canopy:
            df["canopy_percent"] = _to_numeric(df["canopy_percent"]).fillna(0.0)
            if 0 < df["canopy_percent"].max() <= 1.0:
                df["canopy_percent"] = df["canopy_percent"] * 100.0
            df["canopy_percent"] = df["canopy_percent"].clip(0.0, 100.0)

        if has_ndvi and not has_canopy:
            df["canopy_percent"] = (((df["mean_ndvi"] - 0.05) / 0.75) * 70.0).clip(2.0, 95.0)
            auto_mapped_note = " (Canopy % estimated from NDVI)"
        elif has_canopy and not has_ndvi:
            df["mean_ndvi"] = (0.08 + (df["canopy_percent"] / 100.0) * 0.72).clip(0.05, 0.90)
            auto_mapped_note = " (NDVI estimated from Canopy %)"
        elif not has_ndvi and not has_canopy:
            # General fallback: detect any numeric vegetation/feature columns in arbitrary CSVs
            exclude = {"zone_id", "zone_name", "area_km2", "population", "lat", "lon"}
            numeric_candidates = []
            for col in df.columns:
                if col in exclude:
                    continue
                vals = _to_numeric(df[col])
                if vals.notna().sum() >= max(2, len(df) // 2) and vals.nunique(dropna=True) > 1:
                    numeric_candidates.append((col, vals.fillna(vals.median())))

            if not numeric_candidates:
                return jsonify({
                    "status": "error",
                    "message": f"No vegetation or numeric columns found to analyze. Columns detected: {', '.join(df.columns)}"
                }), 400

            # Prioritize columns with tree/veg/green/forest/leaf/height/density keywords
            veg_keywords = ("tree", "veg", "green", "leaf", "forest", "lai", "crown", "biomass", "plant", "evi", "cover", "height", "diameter", "health")
            numeric_candidates.sort(key=lambda item: any(k in item[0].lower() for k in veg_keywords), reverse=True)

            primary_col, primary_vals = numeric_candidates[0]
            p_min, p_max = primary_vals.min(), primary_vals.max()
            p_span = (p_max - p_min) if p_max > p_min else 1.0
            norm_p = (primary_vals - p_min) / p_span

            df["canopy_percent"] = (8.0 + norm_p * 54.0).round(2)
            if len(numeric_candidates) >= 2:
                sec_col, sec_vals = numeric_candidates[1]
                s_min, s_max = sec_vals.min(), sec_vals.max()
                s_span = (s_max - s_min) if s_max > s_min else 1.0
                norm_s = (sec_vals - s_min) / s_span
                df["mean_ndvi"] = (0.12 + norm_s * 0.60).round(3)
                auto_mapped_note = f" (Mapped '{primary_col}' -> Canopy % & '{sec_col}' -> NDVI)"
            else:
                df["mean_ndvi"] = (0.12 + norm_p * 0.60).round(3)
                auto_mapped_note = f" (Mapped '{primary_col}' -> Canopy % & NDVI)"

        # Optional coordinates for dynamic map polygons
        if "lat" in df.columns and "lon" in df.columns:
            df["lat"] = _to_numeric(df["lat"])
            df["lon"] = _to_numeric(df["lon"])

        # Aggregate large point/tree datasets (>250 rows) by zone_name if repeating zones exist
        if len(df) > 250:
            unique_names = df["zone_name"].nunique(dropna=True)
            if 2 <= unique_names <= 150:
                agg_dict = {
                    "mean_ndvi": "mean",
                    "canopy_percent": "mean",
                    "area_km2": "mean",
                    "population": "max",
                }
                if "lat" in df.columns and "lon" in df.columns:
                    agg_dict["lat"] = "mean"
                    agg_dict["lon"] = "mean"
                df = df.groupby("zone_name", as_index=False).agg(agg_dict)
                df["zone_id"] = [f"Z{i+1:02d}" for i in range(len(df))]
                auto_mapped_note += f" (Aggregated into {len(df)} zones)"
            elif len(df) > 500:
                total_rows = len(df)
                df = df.head(500).copy()
                auto_mapped_note += f" (Analyzed first 500 of {total_rows} rows)"

        # Create CityZone objects cleanly
        new_zones = []
        for idx, row in df.iterrows():
            raw_id = row["zone_id"]
            z_id = f"Z{idx+1:02d}" if pd.isna(raw_id) or str(raw_id).strip() in ("", "nan", "None") else str(raw_id).strip()
            raw_name = row["zone_name"]
            z_name = f"Zone {z_id}" if pd.isna(raw_name) or str(raw_name).strip() in ("", "nan", "None") else str(raw_name).strip()

            lat_val = float(row["lat"]) if "lat" in df.columns and pd.notna(row["lat"]) else None
            lon_val = float(row["lon"]) if "lon" in df.columns and pd.notna(row["lon"]) else None

            zone = CityZone(
                zone_id=z_id,
                name=z_name,
                mean_ndvi=float(row["mean_ndvi"]),
                canopy_percent=float(row["canopy_percent"]),
                area_km2=float(row["area_km2"]),
                population=int(row["population"]),
                lat=lat_val,
                lon=lon_val
            )
            new_zones.append(zone)

        if len(new_zones) < 2:
            return jsonify({
                "status": "error",
                "message": "At least 2 zones are required for clustering analysis."
            }), 400

        # Update in-memory active dataset
        ACTIVE_DATA["zones"] = new_zones
        ACTIVE_DATA["custom_source"] = file.filename

        # Re-run pipeline on the imported zones
        zones, clustering = run_pipeline(ACTIVE_DATA["n_clusters"])
        analyzer = CanopyAnalyzer(zones)
        summary_data = analyzer.summary()
        summary_data["silhouette_score"] = clustering.silhouette_score_val
        summary_data["current_k"] = ACTIVE_DATA["n_clusters"]
        summary_data["source"] = file.filename

        return jsonify({
            "status": "success",
            "message": f"Successfully imported and analyzed {len(zones)} zones from '{file.filename}'{auto_mapped_note}.",
            "source": file.filename,
            "n_clusters": ACTIVE_DATA["n_clusters"],
            "summary": summary_data,
            "zones": [z.to_dict() for z in zones]
        })

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": f"Failed to parse CSV: {str(e)}"
        }), 500

@app.route("/api/template", methods=["GET"])
def download_template():
    """Generates a downloadable CSV template with expected column headers and sample data."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["zone_id", "zone_name", "mean_ndvi", "canopy_percent", "area_km2", "population"])
    writer.writerow(["Z01", "Downtown District", 0.15, 11.2, 5.5, 120000])
    writer.writerow(["Z02", "North Riverside", 0.48, 38.5, 9.8, 65000])
    writer.writerow(["Z03", "Forest Reserve", 0.68, 54.0, 14.2, 22000])

    output.seek(0)
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=canopy_import_template.csv"}
    )

@app.route("/api/download/<filename>", methods=["GET"])
def download_sample_dataset(filename):
    """Provides direct 1-click download of sample datasets for evaluation."""
    safe_name = os.path.basename(filename)
    search_dirs = [
        os.path.join(BASE_DIR, "sample_datasets"),
        os.path.join(os.path.dirname(BASE_DIR), "sample_datasets"),
        os.path.join(FRONTEND_DIR, "sample_datasets"),
        os.path.join(BASE_DIR, "data")
    ]
    for s_dir in search_dirs:
        file_path = os.path.join(s_dir, safe_name)
        if os.path.exists(file_path):
            return send_from_directory(s_dir, safe_name, as_attachment=True)
    return jsonify({"error": f"Dataset '{filename}' not found"}), 404

@app.route("/api/reset", methods=["POST"])
def reset_default_dataset():
    """Resets the application dataset back to the default municipal records."""
    zones, clustering = run_pipeline(ACTIVE_DATA["n_clusters"], reload_default=True)
    analyzer = CanopyAnalyzer(zones)
    summary_data = analyzer.summary()
    summary_data["silhouette_score"] = clustering.silhouette_score_val
    summary_data["current_k"] = ACTIVE_DATA["n_clusters"]
    summary_data["source"] = "Default Dataset"

    return jsonify({
        "status": "success",
        "message": "Reset to default municipal dataset successfully.",
        "n_clusters": ACTIVE_DATA["n_clusters"],
        "summary": summary_data,
        "zones": [z.to_dict() for z in zones]
    })

@app.route("/api/zones", methods=["GET"])
def get_zones():
    """Returns all analyzed zones with their cluster category and recommendation."""
    k = request.args.get("n_clusters", default=ACTIVE_DATA["n_clusters"], type=int)
    zones, _ = run_pipeline(k)
    return jsonify({
        "status": "success",
        "source": ACTIVE_DATA["custom_source"] or "Default Dataset",
        "n_clusters": ACTIVE_DATA["n_clusters"],
        "zones": [z.to_dict() for z in zones]
    })

@app.route("/api/summary", methods=["GET"])
def get_summary():
    """Returns city-wide statistics, averages, and cluster distributions."""
    k = request.args.get("n_clusters", default=ACTIVE_DATA["n_clusters"], type=int)
    zones, clustering = run_pipeline(k)
    analyzer = CanopyAnalyzer(zones)
    summary_data = analyzer.summary()
    summary_data["silhouette_score"] = clustering.silhouette_score_val
    summary_data["current_k"] = ACTIVE_DATA["n_clusters"]
    summary_data["source"] = ACTIVE_DATA["custom_source"] or "Default Dataset"

    return jsonify({
        "status": "success",
        "summary": summary_data
    })

@app.route("/api/geojson", methods=["GET"])
def get_geojson():
    """Returns GeoJSON zone polygons enriched with category properties for choropleth mapping."""
    k = request.args.get("n_clusters", default=ACTIVE_DATA["n_clusters"], type=int)
    zones, _ = run_pipeline(k)
    geojson_path = os.path.join(BASE_DIR, "data", "zones.geojson")
    enriched_geojson = get_enriched_geojson(
        geojson_path,
        zones,
        source_name=ACTIVE_DATA["custom_source"] or ""
    )
    return jsonify(enriched_geojson)

@app.route("/api/priority", methods=["GET"])
def get_priority():
    """Returns afforestation candidate zones sorted by lowest canopy cover first."""
    k = request.args.get("n_clusters", default=ACTIVE_DATA["n_clusters"], type=int)
    zones, _ = run_pipeline(k)
    
    priority_zones = [
        z.to_dict() for z in sorted(zones, key=lambda x: x.canopy_percent)
        if z.category in ["Low", "Very Low"]
    ]
    
    return jsonify({
        "status": "success",
        "count": len(priority_zones),
        "priority_zones": priority_zones
    })

@app.route("/api/recluster", methods=["POST"])
def recluster():
    """Dynamically re-runs K-Means clustering with user-specified cluster count."""
    data = request.get_json(silent=True) or request.form or {}
    k = data.get("n_clusters", 3)
    try:
        k = int(k)
    except (ValueError, TypeError):
        k = 3

    zones, clustering = run_pipeline(k)
    analyzer = CanopyAnalyzer(zones)
    summary_data = analyzer.summary()
    summary_data["silhouette_score"] = clustering.silhouette_score_val
    summary_data["current_k"] = ACTIVE_DATA["n_clusters"]
    summary_data["source"] = ACTIVE_DATA["custom_source"] or "Default Dataset"

    return jsonify({
        "status": "success",
        "message": f"Successfully re-clustered zones into {ACTIVE_DATA['n_clusters']} categories.",
        "n_clusters": ACTIVE_DATA["n_clusters"],
        "summary": summary_data,
        "zones": [z.to_dict() for z in zones]
    })

@app.route("/api/export", methods=["GET"])
def export_csv():
    """Exports the complete analyzed dataset as a downloadable CSV file."""
    k = request.args.get("n_clusters", default=ACTIVE_DATA["n_clusters"], type=int)
    zones, _ = run_pipeline(k)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Zone ID", "Zone Name", "Mean NDVI", "Canopy Coverage (%)",
        "Area (km2)", "Population", "Cluster ID", "Category",
        "Afforestation Priority", "Recommended Action"
    ])

    for z in zones:
        writer.writerow([
            z.zone_id,
            z.name,
            round(z.mean_ndvi, 3),
            round(z.canopy_percent, 2),
            round(z.area_km2, 2),
            z.population,
            z.cluster,
            z.category,
            z.recommendation.get("priority", "N/A") if z.recommendation else "N/A",
            z.recommendation.get("action", "N/A") if z.recommendation else "N/A"
        ])

    output.seek(0)
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename=tree_canopy_analysis_k{ACTIVE_DATA['n_clusters']}.csv"}
    )

if __name__ == "__main__":
    print("=" * 60)
    print("  CanopyVision AI Backend Server Active")
    print("  * Local:    http://localhost:5000/")
    print("  * IPv4:     http://127.0.0.1:5000/")
    print("  * REST API: http://localhost:5000/api")
    print("=" * 60)
    app.run(debug=False, use_reloader=False, host="0.0.0.0", port=5000)
