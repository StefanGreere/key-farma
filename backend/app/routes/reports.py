from flask import Blueprint

from ..responses import not_implemented

bp = Blueprint("reports", __name__, url_prefix="/api/reports")

@bp.post("")
def create_report():
    return not_implemented("Raportarea stocului")

@bp.get("")
def list_reports():
    return not_implemented("Lista rapoartelor")