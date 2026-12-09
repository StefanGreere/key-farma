import json
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent
INPUT_FILE = DATA_DIR / "raw_overpass.json"
OUTPUT_FILE = DATA_DIR / "farmacii_bucuresti.geojson"

# lungimile maxime ale coloanelor din tabela pharmacies
MAX_LEN = {"name": 120, "chain": 60, "address": 200, "opening_hours": 120}
NONSTOP_VALUES = {"24/7", "Mo-Su 00:00-24:00"}

# elimina spatiile in plus si taie textul la lungimea coloanei din bd
def clean_text(value, max_len):
    if value is None:
        return None
    value = " ".join(str(value).split())
    return value[:max_len] if value else None

# nodurile au lat/lon direct, iar way-urile au punctul central in center
def get_coordinates(element):
    if element["type"] == "node":
        return element.get("lat"), element.get("lon")
    center = element.get("center", {})
    return center.get("lat"), center.get("lon")

def build_address(tags):
    street = tags.get("addr:street")
    number = tags.get("addr:housenumber")
    if street and number:
        return f"{street} {number}"
    return street

# transforma un element OSM intr-un Feature GeoJSON sau intoarce None daca e invalid
def to_feature(element):
    tags = element.get("tags", {})
    name = clean_text(tags.get("name"), MAX_LEN["name"])
    lat, lon = get_coordinates(element)
    if not name or lat is None or lon is None:
        return None

    lat, lon = round(lat, 7), round(lon, 7)
    opening_hours = clean_text(tags.get("opening_hours"), MAX_LEN["opening_hours"])

    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {
            "osm_ref": f"{element['type']}/{element['id']}",
            "name": name,
            "chain": clean_text(tags.get("brand"), MAX_LEN["chain"]),
            "address": clean_text(build_address(tags), MAX_LEN["address"]),
            "opening_hours": opening_hours,
            "is_nonstop": 1 if opening_hours in NONSTOP_VALUES else 0,
        },
    }

def main():
    raw = json.loads(INPUT_FILE.read_text(encoding="utf-8"))
    elements = raw.get("elements", [])

    features = []
    seen = set()
    skipped_invalid = 0
    skipped_duplicate = 0

    for element in elements:
        feature = to_feature(element)
        if feature is None:
            skipped_invalid += 1
            continue

        props = feature["properties"]
        lon, lat = feature["geometry"]["coordinates"]
        key = (props["name"].lower(), round(lat, 4), round(lon, 4))
        if key in seen:
            skipped_duplicate += 1
            continue
        seen.add(key)
        features.append(feature)

    collection = {"type": "FeatureCollection", "features": features}
    OUTPUT_FILE.write_text(
        json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    def count(field):
        return sum(1 for f in features if f["properties"][field])

    print(f"Elemente brute:          {len(elements)}")
    print(f"Eliminate (fara nume):   {skipped_invalid}")
    print(f"Eliminate (duplicate):   {skipped_duplicate}")
    print(f"Farmacii exportate:      {len(features)}")
    print(f"  cu lant (chain):       {count('chain')}")
    print(f"  cu adresa:             {count('address')}")
    print(f"  cu program:            {count('opening_hours')}")
    print(f"  non-stop:              {count('is_nonstop')}")
    print(f"Salvat in {OUTPUT_FILE}")

if __name__ == "__main__":
    main()