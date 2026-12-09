from flask import Blueprint

from ..responses import not_implemented

bp = Blueprint("pharmacies", __name__, url_prefix="/api/pharmacies")

@bp.get("")
def list_pharmacies():
    return not_implemented("Lista farmaciilor")

@bp.get("/<int:pharmacy_id>")
def get_pharmacy(pharmacy_id):
    return not_implemented("Detaliile farmaciei")