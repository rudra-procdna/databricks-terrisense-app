import base64
import io
import json
import os
import random
import traceback
import warnings
import zipfile
from typing import Dict, Tuple

import folium
import numpy as np
import pandas as pd
from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from geopy.distance import geodesic
from openpyxl.styles import PatternFill
from scipy.spatial import ConvexHull
from scipy.spatial.distance import cdist
from sklearn.cluster import kmeans_plusplus

try:
    from backend.realignment import (
        perform_advanced_realignment,
        perform_incremental_realignment,
    )
except ImportError:
    from realignment import (
        perform_advanced_realignment,
        perform_incremental_realignment,
    )

warnings.filterwarnings("ignore")

app = FastAPI(title="Terrisense Alignment & Realignment API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

api_router = APIRouter(prefix="/api")


def resolve_data_path(filename: str) -> str:
    """Resolve reference CSV path from DATA_DIR (e.g. Unity Catalog Volume) or bundled backend/data."""
    env_dir = os.getenv("DATA_DIR", "").strip()
    if env_dir:
        candidate = os.path.join(env_dir, filename)
        if os.path.exists(candidate):
            return candidate
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(backend_dir, "data", filename)


# 1. Load permanent reference data exactly ONCE on startup
try:
    _city_csv_path = resolve_data_path("city.csv")
    CITY_REF_DF = pd.read_csv(_city_csv_path, usecols=["ZipCode", "City", "Population"])
    CITY_REF_DF["ZipCode"] = CITY_REF_DF["ZipCode"].astype(str).str.zfill(5)
    CITY_REF_DF["Population"] = pd.to_numeric(CITY_REF_DF["Population"], errors="coerce").fillna(0)
    CITY_REF_DF = CITY_REF_DF.sort_values("Population", ascending=False).drop_duplicates("ZipCode")
    print(f"loaded city reference data. rows: {len(CITY_REF_DF)}")
except Exception as e:
    print(f"Warning: Could not load city.csv. Error: {e}")
    CITY_REF_DF = pd.DataFrame(columns=["ZipCode", "City", "Population"])

MASTER_ZIP_DF: pd.DataFrame = pd.DataFrame()


def load_master_geodata(filename: str = "us_zips.csv"):
    global MASTER_ZIP_DF
    filepath = resolve_data_path(filename)

    try:
        if os.path.exists(filepath):
            MASTER_ZIP_DF = pd.read_csv(filepath, dtype=str)
            MASTER_ZIP_DF.columns = MASTER_ZIP_DF.columns.str.strip().str.lower()
            MASTER_ZIP_DF.rename(
                columns={
                    "zip": "zip_code",
                    "zipcode": "zip_code",
                    "zip_code": "zip_code",
                    "postal": "zip_code",
                    "lat": "latitude",
                    "lng": "longitude",
                    "long": "longitude",
                    "latitude": "latitude",
                    "longitude": "longitude",
                },
                inplace=True,
            )

            required = {"zip_code", "latitude", "longitude"}
            if required.issubset(MASTER_ZIP_DF.columns):
                MASTER_ZIP_DF["zip_code"] = MASTER_ZIP_DF["zip_code"].astype(str).str.strip().str.zfill(5)
                MASTER_ZIP_DF["latitude"] = pd.to_numeric(MASTER_ZIP_DF["latitude"], errors="coerce")
                MASTER_ZIP_DF["longitude"] = pd.to_numeric(MASTER_ZIP_DF["longitude"], errors="coerce")
                MASTER_ZIP_DF.dropna(subset=["latitude", "longitude", "zip_code"], inplace=True)
                print(f"loaded master data. rows: {len(MASTER_ZIP_DF)}")
            else:
                print(f"warning: master file missing cols. found: {MASTER_ZIP_DF.columns}")
        else:
            print(f"error: couldnt find the master geo file at {filepath}")
    except Exception as e:
        print(f"failed to load master geo data: {e}")


load_master_geodata()


def safe_int(val, default=0) -> int:
    try:
        if pd.isna(val) or val is None:
            return default
        return int(round(float(val)))
    except (ValueError, TypeError, OverflowError):
        return default


def compute_closest_territories(df: pd.DataFrame, centroids_df: pd.DataFrame) -> np.ndarray:
    coords = df[["latitude", "longitude"]].values
    centroid_coords = centroids_df[["latitude", "longitude"]].values
    if len(centroid_coords) == 0:
        return np.full(len(df), -1)
    distances = cdist(coords, centroid_coords)
    closest_idx = distances.argmin(axis=1)
    centroid_ids = centroids_df["Territory_ID"].values
    return centroid_ids[closest_idx]


def build_status_map(df: pd.DataFrame, k: int) -> Dict[int, Dict[str, int]]:
    status_map = {}
    unique_ids = df["Territory_ID"].dropna().unique()

    for t_id in unique_ids:
        cluster_data = df[df["Territory_ID"] == t_id]
        total_w = cluster_data["final_weight"].sum()
        if pd.isna(total_w):
            total_w = 0.0

        diameter = 0
        if len(cluster_data) >= 2:
            try:
                mins = cluster_data[["latitude", "longitude"]].min()
                maxs = cluster_data[["latitude", "longitude"]].max()
                diameter = geodesic((mins.latitude, mins.longitude), (maxs.latitude, maxs.longitude)).miles
                if pd.isna(diameter):
                    diameter = 0
            except Exception:
                pass

        if total_w > 1150:
            st, msg = "Red", "Overloaded"
        elif total_w < 650:
            st, msg = "Yellow", "Underutilized"
        else:
            st, msg = "Green", "Optimal"

        status_map[safe_int(t_id)] = {
            "Status": st,
            "Message": msg,
            "Weight": safe_int(total_w),
            "ZipCount": len(cluster_data),
            "Diameter": safe_int(diameter),
        }

    return status_map


def apply_closest_territory_assignment(df: pd.DataFrame) -> pd.DataFrame:
    reassigned = df.copy()
    centroid_rows = []
    for territory_id, group in reassigned.groupby("Territory_ID"):
        if group.empty:
            continue
        w_sum = group["final_weight"].sum()
        if pd.notna(w_sum) and w_sum > 0:
            lat = float(np.average(group["latitude"], weights=group["final_weight"]))
            lon = float(np.average(group["longitude"], weights=group["final_weight"]))
        else:
            lat = float(group["latitude"].mean())
            lon = float(group["longitude"].mean())
        if not (pd.isna(lat) or pd.isna(lon)):
            centroid_rows.append(
                {
                    "Territory_ID": safe_int(territory_id),
                    "latitude": lat,
                    "longitude": lon,
                }
            )

    centroids_df = pd.DataFrame(centroid_rows)
    if centroids_df.empty:
        return reassigned
    reassigned["Territory_ID"] = compute_closest_territories(reassigned, centroids_df)
    return reassigned


def run_scenario(df: pd.DataFrame, k: int) -> Tuple[pd.DataFrame, dict]:
    """
    Runs spatial clustering for k territories enforcing capacity constraints (650 - 1150).
    """
    scenario_df = df.copy()

    scenario_df["base_ratio_sum"] = pd.to_numeric(scenario_df["base_ratio_sum"], errors="coerce").fillna(0.0)
    total_ratio = scenario_df["base_ratio_sum"].sum()
    target_factor = k * 1000

    if total_ratio > 0:
        scenario_df["final_weight"] = (scenario_df["base_ratio_sum"] / total_ratio) * target_factor
    elif "rep_count" in scenario_df.columns and scenario_df["rep_count"].sum() > 0:
        total_reps = float(scenario_df["rep_count"].sum())
        scenario_df["final_weight"] = (scenario_df["rep_count"] / total_reps) * target_factor
    else:
        scenario_df["final_weight"] = 0.0

    scenario_df["final_weight"] = scenario_df["final_weight"].fillna(0.0)

    coords = scenario_df[["latitude", "longitude"]].fillna(0).values
    weights = scenario_df["final_weight"].values
    n_points = len(coords)

    if n_points == 0 or k <= 0:
        return scenario_df, {}

    active_mask = weights > 0
    if "rep_count" in scenario_df.columns:
        active_mask = active_mask | (scenario_df["rep_count"].values > 0)

    active_coords = coords[active_mask]
    unique_active = np.unique(active_coords, axis=0) if len(active_coords) > 0 else np.array([])

    if len(unique_active) >= k:
        centroids, _ = kmeans_plusplus(active_coords, k, random_state=42)
    elif len(coords) >= k:
        centroids, _ = kmeans_plusplus(coords, k, random_state=42)
    else:
        centroids = coords[:k] if len(coords) > 0 else np.zeros((k, 2))

    labels = np.full(n_points, -1)

    max_iter = 15
    for _ in range(max_iter):
        distances = cdist(coords, centroids)
        cluster_weights = np.zeros(k)
        labels = np.full(n_points, -1)

        sorted_dist_idx = np.argsort(distances, axis=1)
        if k > 1:
            regrets = (
                distances[np.arange(n_points), sorted_dist_idx[:, 1]]
                - distances[np.arange(n_points), sorted_dist_idx[:, 0]]
            )
        else:
            regrets = np.zeros(n_points)

        order = np.argsort(-regrets)

        for idx in order:
            pt_w = weights[idx]
            assigned = False
            for c in sorted_dist_idx[idx]:
                if cluster_weights[c] + pt_w <= 1150:
                    labels[idx] = c
                    cluster_weights[c] += pt_w
                    assigned = True
                    break

            if not assigned:
                c = sorted_dist_idx[idx][0]
                labels[idx] = c
                cluster_weights[c] += pt_w

        new_centroids = np.zeros((k, 2))
        for c in range(k):
            mask = labels == c
            if np.any(mask):
                w_sum = weights[mask].sum()
                if w_sum > 0:
                    new_centroids[c] = np.average(coords[mask], axis=0, weights=weights[mask])
                else:
                    new_centroids[c] = np.mean(coords[mask], axis=0)
            else:
                new_centroids[c] = centroids[c]

        if np.allclose(centroids, new_centroids):
            break
        centroids = new_centroids

    scenario_df["Territory_ID"] = labels
    status_map = build_status_map(scenario_df, k)
    return scenario_df, status_map


def read_file_smartly(content: bytes, filename: str) -> pd.DataFrame:
    filename = filename.lower()
    try:
        if filename.endswith(".csv"):
            df = pd.read_csv(io.StringIO(content.decode("utf-8")), dtype=str)
        elif filename.endswith((".xls", ".xlsx")):
            df = pd.read_excel(io.BytesIO(content), dtype=str)
        else:
            raise ValueError("bad file type. need csv or excel.")
    except Exception as e:
        raise ValueError(f"failed to read file: {str(e)}")

    df.columns = df.columns.str.strip()
    return df


def preprocess_data(df: pd.DataFrame, column_config: Dict[str, float]) -> pd.DataFrame:
    global MASTER_ZIP_DF

    zip_col = next(
        (
            c
            for c in df.columns
            if c.lower().replace("_", "").replace(" ", "") in ["zip", "zipcode", "postalcode", "rowlabels"]
        ),
        None,
    )
    if not zip_col:
        raise ValueError(f"couldnt find a zip code column. found: {df.columns.tolist()}")

    df[zip_col] = df[zip_col].astype(str).str.split(".").str[0].str.strip()
    df["clean_zip"] = df[zip_col].apply(lambda x: x.zfill(5))

    numeric_cols = []
    for col in column_config.keys():
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)
            numeric_cols.append(col)

    agg_rules = {col: "sum" for col in numeric_cols}
    df_aggregated = (
        df.assign(rep_count=1)
        .groupby("clean_zip")
        .agg({**agg_rules, "rep_count": "sum"})
        .reset_index()
    )

    if MASTER_ZIP_DF.empty:
        raise ValueError("master geo data is missing or failed to load.")

    df_aggregated["is_user_input"] = True

    if "latitude" in df.columns and "longitude" in df.columns:
        coord_map = (
            df[["clean_zip", "latitude", "longitude"]]
            .dropna(subset=["latitude", "longitude"])
            .drop_duplicates("clean_zip")
        )
        merged = pd.merge(df_aggregated, coord_map, on="clean_zip", how="left")
        if merged["latitude"].isna().any() and not MASTER_ZIP_DF.empty:
            merged = merged.merge(
                MASTER_ZIP_DF[["zip_code", "latitude", "longitude"]],
                left_on="clean_zip",
                right_on="zip_code",
                how="left",
                suffixes=("", "_master"),
            )
            merged["latitude"] = merged["latitude"].fillna(merged["latitude_master"])
            merged["longitude"] = merged["longitude"].fillna(merged["longitude_master"])
            merged.drop(columns=["latitude_master", "longitude_master", "zip_code"], errors="ignore", inplace=True)
    else:
        merged = pd.merge(
            df_aggregated,
            MASTER_ZIP_DF[["zip_code", "latitude", "longitude"]],
            left_on="clean_zip",
            right_on="zip_code",
            how="left",
        )

    merged["zip_code"] = merged["clean_zip"]
    merged["is_user_input"] = True
    for col in numeric_cols:
        merged[col] = merged[col].fillna(0)
    merged["rep_count"] = merged["rep_count"].fillna(0).astype(int)

    merged["base_ratio_sum"] = 0.0
    for col, pct in column_config.items():
        if col in merged.columns:
            series = pd.to_numeric(merged[col], errors="coerce").fillna(0)
            total = series.sum()
            if total > 0:
                merged["base_ratio_sum"] += (series / total) * (float(pct) / 100.0)

    if merged["base_ratio_sum"].sum() == 0 and "rep_count" in merged.columns:
        total_reps = merged["rep_count"].sum()
        if total_reps > 0:
            merged["base_ratio_sum"] = merged["rep_count"] / total_reps

    merged["latitude"] = merged["latitude"].astype(float)
    merged["longitude"] = merged["longitude"].astype(float)
    merged.dropna(subset=["latitude", "longitude", "clean_zip"], inplace=True)

    return merged


def generate_map_html(df, stats, k, title, bubble_map=False):
    if "Population" in df.columns and "City" in df.columns:
        df["Population"] = pd.to_numeric(df["Population"], errors="coerce").fillna(0)
        top_cities = df.sort_values("Population", ascending=False).drop_duplicates("Territory_ID")
        city_map = dict(zip(top_cities["Territory_ID"], top_cities["City"].astype(str)))
    else:
        city_map = {}

    valid_coords = df.dropna(subset=["latitude", "longitude"])
    center_lat = valid_coords["latitude"].mean() if not valid_coords.empty else 39.8
    center_lon = valid_coords["longitude"].mean() if not valid_coords.empty else -98.5

    m = folium.Map(location=[center_lat, center_lon], zoom_start=5, prefer_canvas=True, tiles=None)
    folium.TileLayer(
        tiles="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        attr="Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, Intermap, iPC, USGS, FAO, NPS, NRCAN, GeoBase, Kadaster NL, Ordnance Survey, Esri Japan, METI, Esri China (Hong Kong), and the GIS User Community",
        name="Esri WorldStreetMap",
        max_zoom=19,
    ).add_to(m)

    title_html = f'<h3 align="center" style="font-size:16px"><b>{title}</b></h3>'
    m.get_root().html.add_child(folium.Element(title_html))

    unique_ids = df["Territory_ID"].dropna().unique()
    colors = {t_id: "#{:06x}".format(random.randint(0, 0xFFFFFF)) for t_id in unique_ids}

    for t_id in unique_ids:
        c_data = df[df["Territory_ID"] == t_id].dropna(subset=["latitude", "longitude"])
        if len(c_data) < 3:
            continue

        dominant_city = city_map.get(t_id, f"Territory {safe_int(t_id)}")

        try:
            pts = c_data[["latitude", "longitude"]].values
            hull = ConvexHull(pts)
            hull_pts = pts[hull.vertices]

            s = stats.get(safe_int(t_id), {})
            border = "red" if s.get("Status") == "Red" else "black"
            w_disp = s.get("Weight", 0)
            msg_disp = s.get("Message", "Optimal")

            folium.Polygon(
                locations=hull_pts,
                color=border,
                weight=2,
                fill=True,
                fill_color=colors.get(t_id, "#3388ff"),
                fill_opacity=0.4,
                popup=f"<b>{dominant_city}</b><br>ID: {safe_int(t_id)}<br>W: {safe_int(w_disp)}<br>{msg_disp}",
            ).add_to(m)

            mean_lat = c_data["latitude"].mean()
            mean_lon = c_data["longitude"].mean()
            if pd.notna(mean_lat) and pd.notna(mean_lon):
                folium.Marker(
                    [mean_lat, mean_lon],
                    icon=folium.DivIcon(
                        html=f'<div style="font-size:10pt;font-weight:bold;color:black;text-shadow: 1px 1px 2px white;">{dominant_city}</div>'
                    ),
                ).add_to(m)
        except Exception:
            pass

    if "rep_count" in df.columns:
        df["rep_count"] = pd.to_numeric(df["rep_count"], errors="coerce").fillna(0)

    max_hcp = df["rep_count"].max() if (not df.empty and "rep_count" in df.columns and df["rep_count"].max() > 0) else 1.0

    for _, row in df.iterrows():
        lat = row.get("latitude")
        lon = row.get("longitude")
        if pd.isna(lat) or pd.isna(lon):
            continue

        t_id = row["Territory_ID"]
        w = row.get("final_weight", 0)
        hcp_count = row.get("rep_count", 0)

        w_val = float(w) if pd.notna(w) else 0.0
        hcp_val = float(hcp_count) if pd.notna(hcp_count) else 0.0
        if w_val > 0 or hcp_val > 0 or len(df) < 5000:
            r = 2 + (hcp_val / max_hcp) * 16 if bubble_map else 2
            folium.CircleMarker(
                [float(lat), float(lon)],
                radius=r,
                color=colors.get(t_id, "#000000"),
                fill=True,
                fill_opacity=0.7 if bubble_map else 1,
                popup=f"Zip: {row.get('zip_code', row.get('clean_zip', ''))} | {row.get('City', 'Unknown')}<br>HCPs: {safe_int(hcp_val)} | Weight: {safe_int(w_val)}",
            ).add_to(m)

    return m._repr_html_()


def enrich_city_data(base_df: pd.DataFrame) -> pd.DataFrame:
    if "zip_code" in base_df.columns:
        base_df["zip_code"] = base_df["zip_code"].astype(str).str.zfill(5)
        base_df = pd.merge(
            base_df,
            CITY_REF_DF,
            left_on="zip_code",
            right_on="ZipCode",
            how="left",
        )
        base_df["City"] = base_df["City"].fillna("Unknown City")
        base_df["Population"] = base_df["Population"].fillna(0)
    return base_df


def attach_coordinates_if_missing(raw_df: pd.DataFrame) -> pd.DataFrame:
    """Ensure latitude/longitude exist on realignment inputs, falling back to MASTER_ZIP_DF by ZIP."""
    if "latitude" in raw_df.columns and "longitude" in raw_df.columns:
        raw_df["latitude"] = pd.to_numeric(raw_df["latitude"], errors="coerce")
        raw_df["longitude"] = pd.to_numeric(raw_df["longitude"], errors="coerce")
        if not raw_df["latitude"].isna().any() or MASTER_ZIP_DF.empty:
            return raw_df

    zip_col = next((c for c in raw_df.columns if "zip" in c.lower()), None)
    if zip_col and not MASTER_ZIP_DF.empty:
        raw_df["_merge_zip"] = raw_df[zip_col].astype(str).str.split(".").str[0].str.strip().str.zfill(5)
        merged = raw_df.merge(
            MASTER_ZIP_DF[["zip_code", "latitude", "longitude"]],
            left_on="_merge_zip",
            right_on="zip_code",
            how="left",
            suffixes=("", "_master"),
        )
        if "latitude_master" in merged.columns:
            merged["latitude"] = merged["latitude"].fillna(merged["latitude_master"])
            merged["longitude"] = merged["longitude"].fillna(merged["longitude_master"])
            merged.drop(columns=["latitude_master", "longitude_master"], errors="ignore", inplace=True)
        merged.drop(columns=["_merge_zip"], errors="ignore", inplace=True)
        return merged

    return raw_df


def get_market_cols(df: pd.DataFrame, zip_col: str) -> list:
    exclude_cols = {
        "latitude",
        "longitude",
        "cluster_id_original",
        "preserved_baseline_id",
        "territory_id",
        "final_weight",
        "status",
        "temp_zip_display",
        "zipcode",
        "temp_zip_str",
        "city",
        "population",
        zip_col.lower() if zip_col else "",
        "last zip_code",
        "base_ratio_sum",
        "weight_original",
        "cluster_id_minus_5",
        "weight_minus_5",
        "cluster_id_plus_5",
        "weight_plus_5",
        "cluster_id_original_source",
        "zip_code",
    }
    market_cols_raw = [c for c in df.columns if c.lower() not in exclude_cols]

    seen_lower = set()
    market_cols = []
    for col in market_cols_raw:
        col_lower = col.lower()
        if col_lower not in seen_lower:
            seen_lower.add(col_lower)
            market_cols.append(col)
    return market_cols


@api_router.get("/health")
def health_check():
    return {
        "status": "ok",
        "master_zips_loaded": len(MASTER_ZIP_DF),
        "cities_loaded": len(CITY_REF_DF),
    }


@api_router.post("/optimize_map")
async def get_visual_map_scenarios(
    file: UploadFile = File(...),
    num_clusters: int = Form(...),
    column_config: str = Form(...),
):
    try:
        config = json.loads(column_config)
        content = await file.read()

        raw_df = read_file_smartly(content, file.filename)
        base_df = preprocess_data(raw_df, config)
        base_df = enrich_city_data(base_df)

        k_original = int(num_clusters)
        k_low = max(2, k_original - 5)
        k_high = k_original + 5

        scenarios = [
            ("Original", k_original),
            ("Minus_5", k_low),
            ("Plus_5", k_high),
        ]

        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "a", zipfile.ZIP_DEFLATED, False) as zf:
            for name, k in scenarios:
                df_res, _ = run_scenario(base_df, k)
                df_res = apply_closest_territory_assignment(df_res)
                stats_res = build_status_map(df_res, k)
                html_str = generate_map_html(df_res, stats_res, k, f"Scenario: {name} (K={k})", bubble_map=True)
                zf.writestr(f"map_{name}_k{k}.html", html_str)

        zip_buffer.seek(0)
        headers = {"Content-Disposition": 'attachment; filename="territory_maps_comparison.zip"'}
        return StreamingResponse(zip_buffer, media_type="application/zip", headers=headers)

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@api_router.post("/optimize_excel")
async def get_excel_scenarios(
    file: UploadFile = File(...),
    num_clusters: int = Form(...),
    column_config: str = Form(...),
):
    try:
        config = json.loads(column_config)
        content = await file.read()
        raw_df = read_file_smartly(content, file.filename)
        base_df = preprocess_data(raw_df, config)
        base_df = enrich_city_data(base_df)

        k_original = int(num_clusters)
        k_low = max(2, k_original - 5)
        k_high = k_original + 5

        scenarios = [
            ("Original", k_original),
            ("Minus_5", k_low),
            ("Plus_5", k_high),
        ]

        final_export_df = base_df.copy()

        for name, k in scenarios:
            df_res, _ = run_scenario(base_df, k)
            df_res = apply_closest_territory_assignment(df_res)
            final_export_df[f"Cluster_ID_{name}"] = df_res["Territory_ID"]
            final_export_df[f"Weight_{name}"] = df_res["final_weight"]

        final_export_df["Rep_Count"] = base_df["rep_count"]

        if "is_user_input" in final_export_df.columns:
            final_export_df = final_export_df[final_export_df["is_user_input"] == True].copy()
            final_export_df.drop(columns=["is_user_input"], errors="ignore", inplace=True)

        for col in final_export_df.columns:
            if "Cluster_ID_Original" in col:
                final_export_df.sort_values(col, inplace=True)
                break

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            final_export_df.to_excel(writer, index=False, sheet_name="Consolidated_Scenarios")

        output.seek(0)
        headers = {"Content-Disposition": 'attachment; filename="territory_analysis.xlsx"'}
        return Response(
            content=output.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers=headers,
        )

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


def _extract_market_data(row, market_cols: list) -> dict:
    m_data = {}
    for m_col in market_cols:
        val = row[m_col]
        if pd.isna(val):
            m_data[m_col] = None
        else:
            try:
                if isinstance(val, (int, float)):
                    m_data[m_col] = val
                else:
                    string_val = str(val).strip()
                    m_data[m_col] = float(string_val) if "." in string_val else int(string_val)
            except ValueError:
                m_data[m_col] = str(val)
    return m_data


@api_router.post("/realign")
async def realign_endpoint(
    file: UploadFile = File(...),
    target_k: int = Form(...),
    stability_weight: float = Form(0.5),
):
    try:
        content = await file.read()
        raw_df = read_file_smartly(content, file.filename)

        if "Cluster_ID_Original" not in raw_df.columns or "base_ratio_sum" not in raw_df.columns:
            return {
                "success": False,
                "error": "Uploaded file must contain 'Cluster_ID_Original' and 'base_ratio_sum' columns.",
            }

        raw_df["base_ratio_sum"] = pd.to_numeric(raw_df["base_ratio_sum"], errors="coerce").fillna(0)
        raw_df = attach_coordinates_if_missing(raw_df)
        df_clean = raw_df.dropna(subset=["latitude", "longitude"])

        df_res = perform_incremental_realignment(df_clean.copy(), target_k, stability_weight)

        zip_col = next((col for col in df_res.columns if "zip" in col.lower()), None)
        if zip_col:
            try:
                df_res["temp_zip_str"] = df_res[zip_col].astype(str).str.split(".").str[0].str.zfill(5)
                df_res.drop(columns=["City", "Population"], errors="ignore", inplace=True)
                df_res = df_res.merge(
                    CITY_REF_DF,
                    left_on="temp_zip_str",
                    right_on="ZipCode",
                    how="left",
                )
                df_res.drop(columns=["temp_zip_str", "ZipCode"], errors="ignore", inplace=True)
                df_res["City"] = df_res["City"].fillna("Unknown City")
                df_res["Population"] = pd.to_numeric(df_res["Population"], errors="coerce").fillna(0)
            except Exception as e:
                print(f"Warning: Could not merge city data in realign. Error: {e}")

        new_city_map = {}
        orig_city_map = {}
        if "Population" in df_res.columns and "City" in df_res.columns:
            try:
                df_res["Population"] = pd.to_numeric(df_res["Population"], errors="coerce").fillna(0)
                top_new = df_res.sort_values("Population", ascending=False).drop_duplicates("Territory_ID")
                new_city_map = dict(zip(top_new["Territory_ID"], top_new["City"].astype(str)))

                top_orig = df_res.sort_values("Population", ascending=False).drop_duplicates("Cluster_ID_Original")
                orig_city_map = dict(zip(top_orig["Cluster_ID_Original"], top_orig["City"].astype(str)))
            except Exception as e:
                print(f"Warning: Could not precalculate dominant cities. Error: {e}")

        stats_res = build_status_map(df_res, target_k)
        html_str = generate_map_html(
            df_res,
            stats_res,
            target_k,
            f"Realignment (K={target_k}, Stability={stability_weight})",
            bubble_map=True,
        )

        if zip_col:
            df_res["temp_zip_display"] = df_res[zip_col].astype(str).str.split(".").str[0].str.zfill(5)
        else:
            fallback_col = "ZipCode" if "ZipCode" in df_res.columns else df_res.columns[0]
            df_res["temp_zip_display"] = df_res[fallback_col].astype(str).str.split(".").str[0].str.zfill(5)
            zip_col = fallback_col

        market_cols = get_market_cols(df_res, zip_col)
        new_to_dom_map = {}
        comparison = []
        unique_new_ids = sorted(df_res["Territory_ID"].unique())

        for new_id in unique_new_ids:
            df_new_t = df_res[df_res["Territory_ID"] == new_id]
            new_zips_count = len(df_new_t)

            if new_zips_count > 0 and not df_new_t["Cluster_ID_Original"].empty:
                mode_res = df_new_t["Cluster_ID_Original"].mode()
                if not mode_res.empty:
                    dominant_orig_id = mode_res.iloc[0]
                    new_to_dom_map[new_id] = dominant_orig_id
                    orig_zips_count = len(df_clean[df_clean["Cluster_ID_Original"] == dominant_orig_id])

                    df_orig_t = df_clean[df_clean["Cluster_ID_Original"] == dominant_orig_id]
                    orig_indices = set(df_orig_t.index)
                    new_indices = set(df_new_t.index)
                    disrupted_zips = max(len(new_indices - orig_indices), len(orig_indices - new_indices))
                else:
                    dominant_orig_id = "Unknown"
                    orig_zips_count = 0
                    disrupted_zips = 0
            else:
                dominant_orig_id = "Unknown"
                orig_zips_count = 0
                disrupted_zips = 0

            net_change = new_zips_count - orig_zips_count
            hcp_change = -float(disrupted_zips) if net_change < 0 else float(disrupted_zips)
            pct_change = (hcp_change / orig_zips_count * 100.0) if orig_zips_count > 0 else 0.0

            try:
                if isinstance(dominant_orig_id, (int, float)) and not pd.isna(dominant_orig_id):
                    dom_str = str(int(dominant_orig_id))
                else:
                    dom_str = str(dominant_orig_id)
            except Exception:
                dom_str = str(dominant_orig_id)

            new_city_name = new_city_map.get(new_id, f"Territory {new_id}")
            orig_city_name = (
                orig_city_map.get(dominant_orig_id, f"Territory {dom_str}")
                if dom_str != "Unknown"
                else "Unknown"
            )

            if dom_str != "Unknown" and new_city_name != orig_city_name:
                territory_name = f"{new_city_name} (ex-{orig_city_name})"
            else:
                territory_name = new_city_name

            zips_list = [
                {
                    "zip_code": str(row["temp_zip_display"]),
                    "city": str(row.get("City", "Unknown City")),
                    "hcp_count": float(row.get("base_ratio_sum", 0)),
                    "market_data": _extract_market_data(row, market_cols),
                }
                for _, row in df_new_t.iterrows()
            ]

            comparison.append(
                {
                    "Territory_ID": safe_int(new_id),
                    "Territory_Name": territory_name,
                    "Original_HCPs": safe_int(orig_zips_count),
                    "New_HCPs": safe_int(new_zips_count),
                    "HCP_Change": float(hcp_change),
                    "Percent_Change": float(pct_change),
                    "zip_codes": zips_list,
                }
            )

        def calculate_status(row):
            dom_id = new_to_dom_map.get(row["Territory_ID"])
            return "Retained" if row["Cluster_ID_Original"] == dom_id else "Disrupted"

        df_res["Status"] = df_res.apply(calculate_status, axis=1)
        df_disrupted = df_res[df_res["Status"] == "Disrupted"]

        out_excel = io.BytesIO()
        with pd.ExcelWriter(out_excel, engine="openpyxl") as writer:
            df_res.to_excel(writer, index=False, sheet_name="Full_Alignment")
            df_disrupted.to_excel(writer, index=False, sheet_name="Audit_Disrupted_ZIPs")

        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "a", zipfile.ZIP_DEFLATED, False) as zf:
            zf.writestr(f"realigned_map_k{target_k}.html", html_str)
            zf.writestr(f"realigned_data_k{target_k}.xlsx", out_excel.getvalue())

        zip_buffer.seek(0)
        zip_base64 = base64.b64encode(zip_buffer.getvalue()).decode("utf-8")

        return {
            "success": True,
            "zip_data": zip_base64,
            "comparison": comparison,
        }

    except Exception as e:
        traceback.print_exc()
        return {"success": False, "error": str(e)}


@api_router.post("/realign_advanced")
async def realign_advanced_endpoint(
    file: UploadFile = File(...),
    target_k: int = Form(...),
    stability_weight: float = Form(...),
    locked_territories: str = Form(""),
):
    try:
        content = await file.read()
        raw_df = read_file_smartly(content, file.filename)

        if "Cluster_ID_Original" not in raw_df.columns or "base_ratio_sum" not in raw_df.columns:
            return {
                "success": False,
                "error": "Uploaded file must contain 'Cluster_ID_Original' and 'base_ratio_sum' columns.",
            }

        raw_df["base_ratio_sum"] = pd.to_numeric(raw_df["base_ratio_sum"], errors="coerce").fillna(0)
        raw_df = attach_coordinates_if_missing(raw_df)
        df_clean = raw_df.dropna(subset=["latitude", "longitude"]).copy()

        locked_ids = []
        if locked_territories.strip():
            locked_ids = [int(x.strip()) for x in locked_territories.split(",") if x.strip()]

        df_res = perform_advanced_realignment(df_clean.copy(), target_k, stability_weight, locked_ids)

        zip_col = next((col for col in df_res.columns if "zip" in col.lower()), None)
        if zip_col:
            try:
                df_res["temp_zip_str"] = df_res[zip_col].astype(str).str.split(".").str[0].str.zfill(5)
                df_res.drop(columns=["City", "Population"], errors="ignore", inplace=True)
                df_res = df_res.merge(
                    CITY_REF_DF,
                    left_on="temp_zip_str",
                    right_on="ZipCode",
                    how="left",
                )
                df_res.drop(columns=["temp_zip_str", "ZipCode"], errors="ignore", inplace=True)
                df_res["City"] = df_res["City"].fillna("Unknown City")
                df_res["Population"] = pd.to_numeric(df_res["Population"], errors="coerce").fillna(0)
            except Exception as e:
                print(f"Warning: Could not merge city data in realign_advanced. Error: {e}")
                if "City" not in df_res.columns:
                    df_res["City"] = "Unknown City"

        actual_k = df_res["Territory_ID"].nunique()
        total_ratio = df_res["base_ratio_sum"].sum()
        if total_ratio > 0:
            df_res["final_weight"] = (df_res["base_ratio_sum"] / total_ratio) * (actual_k * 1000)
        else:
            df_res["final_weight"] = 0

        df_res["Cluster_ID_Original"] = (
            pd.to_numeric(df_res["Cluster_ID_Original"], errors="coerce").fillna(0).astype(int).astype(str)
        )
        df_res["Preserved_Baseline_ID"] = (
            pd.to_numeric(df_res["Preserved_Baseline_ID"], errors="coerce").fillna(0).astype(int).astype(str)
        )

        stats_res = build_status_map(df_res, actual_k)
        html_str = generate_map_html(
            df_res,
            stats_res,
            actual_k,
            f"Advanced Realignment (K={actual_k}, Stability={stability_weight})",
            bubble_map=True,
        )

        df_comp = (
            df_res.pivot_table(
                index="Cluster_ID_Original",
                columns="Preserved_Baseline_ID",
                values="base_ratio_sum",
                aggfunc="sum",
            )
            .fillna(0)
            .reset_index()
        )
        df_comp["Total_Original_HCPs"] = df_comp.iloc[:, 1:].sum(axis=1)

        df_disrupted = df_res[df_res["Cluster_ID_Original"] != df_res["Preserved_Baseline_ID"]].copy()

        out_excel = io.BytesIO()
        with pd.ExcelWriter(out_excel, engine="openpyxl") as writer:
            df_comp.to_excel(writer, index=False, sheet_name="Territory_Movement_Matrix")
            df_disrupted.to_excel(writer, index=False, sheet_name="Audit_Disrupted_ZIPs")

            if locked_ids:
                locked_ids_str = [str(x) for x in locked_ids]
                df_locked_audit = df_res[df_res["Cluster_ID_Original"].isin(locked_ids_str)].copy()

                if not df_locked_audit.empty:
                    audit_zip_col = next(
                        (
                            c
                            for c in df_locked_audit.columns
                            if c.lower().replace("_", "").replace(" ", "") in ["zip", "zipcode", "cleanzip", "postalcode"]
                        ),
                        None,
                    )
                    audit_cols = []
                    if audit_zip_col:
                        audit_cols.append(audit_zip_col)
                    audit_cols += ["Cluster_ID_Original", "Preserved_Baseline_ID", "base_ratio_sum"]
                    if "City" in df_locked_audit.columns:
                        audit_cols.append("City")
                    if "latitude" in df_locked_audit.columns:
                        audit_cols += ["latitude", "longitude"]

                    audit_cols = [c for c in audit_cols if c in df_locked_audit.columns]
                    df_locked_audit = df_locked_audit[audit_cols].copy()

                    df_locked_audit["Lock_Status"] = df_locked_audit.apply(
                        lambda r: "Verified_Frozen"
                        if str(r["Cluster_ID_Original"]) == str(r["Preserved_Baseline_ID"])
                        else "ALERT_Changed",
                        axis=1,
                    )

                    df_locked_audit.sort_values(["Cluster_ID_Original", "Lock_Status"], ascending=[True, False], inplace=True)
                    df_locked_audit.to_excel(writer, index=False, sheet_name="Locked_Territory_Audit")

                    ws = writer.sheets["Locked_Territory_Audit"]
                    red_fill = PatternFill(start_color="FFCCCC", end_color="FFCCCC", fill_type="solid")
                    green_fill = PatternFill(start_color="CCFFCC", end_color="CCFFCC", fill_type="solid")
                    status_col_idx = df_locked_audit.columns.get_loc("Lock_Status") + 1
                    for row_idx in range(2, ws.max_row + 1):
                        status_cell = ws.cell(row=row_idx, column=status_col_idx)
                        fill_color = red_fill if status_cell.value == "ALERT_Changed" else green_fill
                        for col_idx in range(1, ws.max_column + 1):
                            ws.cell(row=row_idx, column=col_idx).fill = fill_color

            orig_counts = df_res.groupby("Cluster_ID_Original").size().to_dict()
            orig_weights = df_res.groupby("Cluster_ID_Original")["base_ratio_sum"].sum().to_dict()

            new_counts = df_res.groupby("Preserved_Baseline_ID").size().to_dict()
            new_weights = df_res.groupby("Preserved_Baseline_ID")["base_ratio_sum"].sum().to_dict()

            mapping_df = df_res[["Preserved_Baseline_ID", "Territory_ID"]].drop_duplicates()
            baseline_to_new_map = dict(zip(mapping_df["Preserved_Baseline_ID"], mapping_df["Territory_ID"]))

            if zip_col:
                df_res["temp_zip_display"] = df_res[zip_col].astype(str).str.split(".").str[0].str.zfill(5)
            else:
                fallback_col = "ZipCode" if "ZipCode" in df_res.columns else df_res.columns[0]
                df_res["temp_zip_display"] = df_res[fallback_col].astype(str).str.split(".").str[0].str.zfill(5)
                zip_col = fallback_col

            market_cols = get_market_cols(df_res, zip_col)
            all_terr_ids = sorted(
                list(set(list(orig_counts.keys()) + list(new_counts.keys()))),
                key=lambda x: str(x),
            )

            summary_data = []
            comparison_list = []

            for tid in all_terr_ids:
                o_count = orig_counts.get(tid, 0)
                o_weight = orig_weights.get(tid, 0.0)
                n_count = new_counts.get(tid, 0)
                n_weight = new_weights.get(tid, 0.0)

                new_dense_id = baseline_to_new_map.get(tid, "Dissolved")
                is_locked = "Yes" if locked_ids and str(tid) in [str(x) for x in locked_ids] else "No"
                is_dissolved = "Yes" if n_count == 0 else "No"

                summary_data.append(
                    {
                        "Original_Territory_ID": tid,
                        "New_Territory_ID": new_dense_id,
                        "Is_Locked": is_locked,
                        "Is_Dissolved": is_dissolved,
                        "Original_Total_ZIPs": o_count,
                        "New_Total_ZIPs": n_count,
                        "ZIPs_Diff": n_count - o_count,
                        "Original_Total_Weight": o_weight,
                        "New_Total_Weight": n_weight,
                        "Weight_Diff": n_weight - o_weight,
                    }
                )

                if n_count > 0:
                    pct_change = ((n_weight - o_weight) / o_weight * 100.0) if o_weight > 0 else 0.0
                    df_new_t = df_res[df_res["Territory_ID"] == safe_int(new_dense_id)]
                    zips_list = [
                        {
                            "zip_code": str(row["temp_zip_display"]),
                            "city": str(row.get("City", "Unknown City")),
                            "hcp_count": float(row.get("base_ratio_sum", 0)),
                            "market_data": _extract_market_data(row, market_cols),
                        }
                        for _, row in df_new_t.iterrows()
                    ]

                    comparison_list.append(
                        {
                            "Original_Territory_ID": tid,
                            "New_Territory_ID": safe_int(new_dense_id),
                            "Territory_ID": safe_int(new_dense_id),
                            "Territory_Name": f"Territory {new_dense_id}" + (" (Locked)" if is_locked == "Yes" else ""),
                            "Original_HCPs": safe_int(o_count),
                            "New_HCPs": safe_int(n_count),
                            "HCP_Change": safe_int(n_count) - safe_int(o_count),
                            "Percent_Change": float(pct_change),
                            "zip_codes": zips_list,
                        }
                    )

            df_summary = pd.DataFrame(summary_data)
            df_summary.sort_values(["Is_Dissolved", "New_Territory_ID"], ascending=[True, True], inplace=True)
            df_summary.to_excel(writer, index=False, sheet_name="Territory_Summary")
            df_res.to_excel(writer, index=False, sheet_name="Full_Alignment")

        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "a", zipfile.ZIP_DEFLATED, False) as zf:
            zf.writestr(f"realigned_advanced_map_k{actual_k}.html", html_str)
            zf.writestr(f"realigned_advanced_data_k{actual_k}.xlsx", out_excel.getvalue())
        zip_buffer.seek(0)
        zip_base64 = base64.b64encode(zip_buffer.getvalue()).decode("utf-8")

        return {
            "success": True,
            "zip_data": zip_base64,
            "comparison": comparison_list,
        }

    except Exception as e:
        traceback.print_exc()
        return {"success": False, "error": str(e)}


import shutil
import tempfile

app.include_router(api_router)

# Serve exported static Next.js UI at "/"
# Prefer static_ui.zip (extracted cleanly to temp dir on startup) so single-file upload works reliably in Databricks Workspace UI.
_app_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_static_zip_path = os.path.join(_app_root, "static_ui.zip")
_static_ui_dir = os.path.join(_app_root, "static_ui")

if os.path.isfile(_static_zip_path):
    _extracted_ui_dir = os.path.join(tempfile.gettempdir(), "terrisense_static_ui")
    if os.path.exists(_extracted_ui_dir):
        shutil.rmtree(_extracted_ui_dir, ignore_errors=True)
    os.makedirs(_extracted_ui_dir, exist_ok=True)
    with zipfile.ZipFile(_static_zip_path, "r") as zf:
        zf.extractall(_extracted_ui_dir)
    _mount_dir = _extracted_ui_dir
elif os.path.isdir(_static_ui_dir):
    _mount_dir = _static_ui_dir
else:
    _mount_dir = None

if _mount_dir and os.path.isdir(_mount_dir):
    app.mount("/", StaticFiles(directory=_mount_dir, html=True), name="ui")
