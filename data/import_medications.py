import csv
import os
from pathlib import Path

import psycopg
from dotenv import load_dotenv

DATA_DIR = Path(__file__).resolve().parent
load_dotenv(DATA_DIR.parent / "backend" / ".env")

CSV_PATH = DATA_DIR / "medications.csv"
DATABASE_URL = os.environ["DATABASE_URL"]

INSERT_SQL = """
insert into medications (name, dci, form, strength, rx_required)
values (%(name)s, %(dci)s, %(form)s, %(strength)s, %(rx_required)s)
on conflict (lower(name), coalesce(form, ''), coalesce(strength, '')) do nothing
"""

def to_row(record, line_no):
    name = record["name"].strip()
    dci = record["dci"].strip()
    rx = record["rx_required"].strip().lower()
    if not name or not dci:
        raise ValueError(f"Linia {line_no}: name si dci sunt obligatorii")
    if rx not in ("da", "nu"):
        raise ValueError(f"Linia {line_no}: rx_required trebuie sa fie 'da' sau 'nu'")
    return {
        "name": name,
        "dci": dci,
        "form": record["form"].strip() or None,
        "strength": record["strength"].strip() or None,
        "rx_required": rx == "da",
    }

def read_rows():
    with CSV_PATH.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        return [to_row(record, line_no) for line_no, record in enumerate(reader, start=2)]

def main():
    rows = read_rows()
    print(f"Citite din {CSV_PATH.name}: {len(rows)} medicamente")

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute("select count(*) from medications")
            before = cur.fetchone()[0]
            cur.executemany(INSERT_SQL, rows)
            cur.execute("select count(*), count(*) filter (where rx_required) from medications")
            total, with_rx = cur.fetchone()

    print(f"Adaugate acum: {total - before}")
    print(f"In tabela medications: {total} medicamente, {with_rx} cu reteta")

if __name__ == "__main__":
    main()