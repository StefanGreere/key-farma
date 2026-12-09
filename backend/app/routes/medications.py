from flask import Blueprint

from ..responses import not_implemented

bp = Blueprint("medications", __name__, url_prefix="/api/medications")

@bp.get("")
def search_medications():
    return not_implemented("Cautarea medicamentelor")

@bp.get("/<int:medication_id>")
def get_medication(medication_id):
    return not_implemented("Detaliile medicamentului")