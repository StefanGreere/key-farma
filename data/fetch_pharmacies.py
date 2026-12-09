import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent
QUERY_FILE = DATA_DIR / "pharmacies_bucuresti.overpassql"
OUTPUT_FILE = DATA_DIR / "raw_overpass.json"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

def fetch_overpass(query: str) -> dict:
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    request = urllib.request.Request(
        OVERPASS_URL,
        data=body,
        headers={"User-Agent": "key-farma-student-project/1.0"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.load(response)

def main() -> None:
    query = QUERY_FILE.read_text(encoding="utf-8")
    print(f"Trimit interogarea din {QUERY_FILE.name} catre Overpass...")
    result = fetch_overpass(query)

    elements = result.get("elements", [])
    counts = {}
    for element in elements:
        counts[element["type"]] = counts.get(element["type"], 0) + 1

    result["key_farma_fetched_at"] = datetime.now(timezone.utc).isoformat()
    OUTPUT_FILE.write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"Total elemente: {len(elements)} {counts}")
    print(f"Salvat in {OUTPUT_FILE}")

if __name__ == "__main__":
    main()