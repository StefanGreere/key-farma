import json
import time
import urllib.parse
import urllib.request
from pathlib import Path
import urllib.error

DATA_DIR = Path(__file__).resolve().parent
GEOJSON_FILE = DATA_DIR / "farmacii_bucuresti.geojson"
CACHE_FILE = DATA_DIR / "nominatim_cache.json"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
USER_AGENT = "key-farma-student-project/1.0"
MAX_ADDRESS_LEN = 200  # lungimea coloanei address din tabela pharmacies

# nominatim are o limita de 1 cerere pe secunda, deci scriptul va dura cateva minute
def reverse_geocode(lat, lon, attempts=3):
    params = urllib.parse.urlencode({
        "format": "jsonv2",
        "lat": lat,
        "lon": lon,
        "zoom": 18,
        "addressdetails": 1,
        "accept-language": "ro",
    })
    request = urllib.request.Request(
        f"{NOMINATIM_URL}?{params}",
        headers={"User-Agent": USER_AGENT},
    )
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.load(response)
        except urllib.error.URLError as error:
            if attempt == attempts:
                raise
            print(f"  Eroare de retea ({error.reason}), reincerc in 5 secunde...")
            time.sleep(5)

# construieste Strada X 12 din raspunsul Nominatim sau None daca nu exista strada
def format_address(result):
    address = result.get("address", {})
    street = address.get("road") or address.get("pedestrian")
    if not street:
        return None
    number = address.get("house_number")
    text = f"{street} {number}" if number else street
    return text[:MAX_ADDRESS_LEN]

def main():
    collection = json.loads(GEOJSON_FILE.read_text(encoding="utf-8"))
    cache = {}
    if CACHE_FILE.exists():
        cache = json.loads(CACHE_FILE.read_text(encoding="utf-8"))

    kept = []
    already_had = 0
    found = 0
    removed = 0

    try:
        for feature in collection["features"]:
            props = feature["properties"]
            if props.get("address"):
                kept.append(feature)
                already_had += 1
                continue

            osm_ref = props["osm_ref"]
            if osm_ref not in cache:
                lon, lat = feature["geometry"]["coordinates"]
                print(f"Caut adresa pentru {props['name']} ({osm_ref})...")
                cache[osm_ref] = reverse_geocode(lat, lon)
                time.sleep(1.1)  # regula Nominatim, maxim o cerere pe secunda

            address = format_address(cache[osm_ref])
            if address:
                props["address"] = address
                kept.append(feature)
                found += 1
            else:
                removed += 1
    finally:
        # cache-ul se salveaza chiar daca scriptul se opreste la jumatate
        CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")

    collection["features"] = kept
    GEOJSON_FILE.write_text(
        json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"Aveau deja adresa:        {already_had}")
    print(f"Adresa gasita (Nominatim): {found}")
    print(f"Eliminate (fara strada):  {removed}")
    print(f"Farmacii in GeoJSON:      {len(kept)}")
    print(f"Salvat in {GEOJSON_FILE}")

if __name__ == "__main__":
    main()