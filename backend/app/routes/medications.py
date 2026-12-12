import unicodedata

from flask import Blueprint, request
from sqlalchemy import case, or_

from ..extensions import db
from ..models import Medication
from ..responses import error, success

bp = Blueprint("medications", __name__, url_prefix="/api/medications")

MIN_QUERY_LENGTH = 2
MAX_QUERY_LENGTH = 100
DEFAULT_LIMIT = 10
MAX_LIMIT = 25
LIKE_ESCAPE = "\\"

def _strip_diacritics(text):
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))

def _escape_like(text):
    return (
        text.replace(LIKE_ESCAPE, LIKE_ESCAPE * 2)
        .replace("%", LIKE_ESCAPE + "%")
        .replace("_", LIKE_ESCAPE + "_")
    )

@bp.get("")
def search_medications():
    query = _strip_diacritics(request.args.get("q", "")).strip()
    if len(query) < MIN_QUERY_LENGTH:
        return error(f"Introdu cel putin {MIN_QUERY_LENGTH} caractere pentru cautare")
    if len(query) > MAX_QUERY_LENGTH:
        return error(f"Textul cautat poate avea cel mult {MAX_QUERY_LENGTH} caractere")

    limit = request.args.get("limit", DEFAULT_LIMIT, type=int)
    limit = max(1, min(limit, MAX_LIMIT))

    term = _escape_like(query)
    contains = f"%{term}%"
    prefix = f"{term}%"

    relevance = case(
        (Medication.name.ilike(prefix, escape=LIKE_ESCAPE), 0),
        (Medication.dci.ilike(prefix, escape=LIKE_ESCAPE), 1),
        else_=2,
    )
    stmt = (
        db.select(Medication)
        .where(or_(
            Medication.name.ilike(contains, escape=LIKE_ESCAPE),
            Medication.dci.ilike(contains, escape=LIKE_ESCAPE),
        ))
        .order_by(relevance, Medication.name, Medication.strength)
        .limit(limit)
    )
    medications = db.session.scalars(stmt).all()
    return success([medication.to_dict() for medication in medications])

@bp.get("/<int:medication_id>")
def get_medication(medication_id):
    medication = db.session.get(Medication, medication_id)
    if medication is None:
        return error("Medicamentul nu a fost gasit", 404)
    return success(medication.to_dict())