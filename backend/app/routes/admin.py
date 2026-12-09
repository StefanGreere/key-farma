from flask import Blueprint

from ..responses import not_implemented
from ..security import require_role

bp = Blueprint("admin", __name__, url_prefix="/api/admin")

@bp.get("/reports/flagged")
@require_role("admin")
def flagged_reports():
    return not_implemented("Rapoartele semnalate")

@bp.post("/users/<uuid:user_id>/verify")
@require_role("admin")
def verify_pharmacist(user_id):
    return not_implemented("Verificarea farmacistului")