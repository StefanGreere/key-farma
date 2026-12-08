import json
import os
import urllib.parse
import urllib.request
from pathlib import Path

import psycopg
from dotenv import load_dotenv

DATA_DIR = Path(__file__).resolve().parent
load_dotenv(DATA_DIR / ".env")
load_dotenv(DATA_DIR.parent / "backend" / ".env")

FEATURE_LAYER_URL = os.environ["FEATURE_LAYER_URL"].rstrip("/")
ARCGIS_API_KEY = os.environ["ARCGIS_API_KEY"]
DATABASE_URL = os.environ["DATABASE_URL"]

UPSERT_SQL = """
insert into pharmacies
    (osm_id, name, chain, address, opening_hours, is_nonstop, lat, lon, arcgis_oid)
values
    (%(osm_id)s, %(name)s, %(chain)s, %(address)s, %(opening_hours)s,
     %(is_nonstop)s, %(lat)s, %(lon)s, %(arcgis_oid)s)
on conflict (osm_id) do update set
    name          = excluded.name,
    chain         = excluded.chain,
    address       = excluded.address,
    opening_hours = excluded.opening_hours,
    is_nonstop    = excluded.is_nonstop,
    lat           = excluded.lat,
    lon           = excluded.lon,
    arcgis_oid    = excluded.arcgis_oid
"""

def fetch_features():
    params = urllib.parse.urlencode({
        "where": "1=1",
        "outFields": "*",
        "returnGeometry": "true",
        "outSR": "4326",
        "f": "json",
        "token": ARCGIS_API_KEY,
    })
    url = f"{FEATURE_LAYER_URL}/query?{params}"
    with urllib.request.urlopen(url, timeout=60) as response:
        data = json.load(response)

    if "error" in data:
        raise RuntimeError(f"Eroare ArcGIS: {data['error']}")
    if data.get("exceededTransferLimit"):
        raise RuntimeError("Stratul are mai multe randuri decat o singura cerere poate intoarce")

    return data["objectIdFieldName"], data["features"]

def to_row(feature, oid_field):
    attrs = feature["attributes"]
    geometry = feature["geometry"]
    return {
        "osm_id": int(attrs["osm_ref"].split("/")[1]),
        "name": attrs["name"],
        "chain": attrs["chain"],
        "address": attrs["address"],
        "opening_hours": attrs["opening_hours"],
        "is_nonstop": bool(attrs["is_nonstop"]),
        "lat": geometry["y"],
        "lon": geometry["x"],
        "arcgis_oid": attrs[oid_field],
    }

def main():
    print("Citesc farmaciile din Feature Layer...")
    oid_field, features = fetch_features()
    rows = [to_row(feature, oid_field) for feature in features]
    print(f"Primite din ArcGIS: {len(rows)} (camp cheie: {oid_field})")

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.executemany(UPSERT_SQL, rows)
            cur.execute(
                "select count(*), count(arcgis_oid), count(*) filter (where is_nonstop) "
                "from pharmacies"
            )
            total, with_oid, nonstop = cur.fetchone()

    print(f"In tabela pharmacies: {total} farmacii, {with_oid} cu arcgis_oid, {nonstop} non-stop")

if __name__ == "__main__":
    main()