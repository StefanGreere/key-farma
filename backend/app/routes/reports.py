from decimal import Decimal

from flask import Blueprint, current_app, g, request
from sqlalchemy import text

from ..extensions import db
from ..freshness_job import remember_current_state
from ..models import Medication, Pharmacy, StockReport
from ..realtime import emit_stock_update
from ..reputation import review_reports
from ..responses import error, not_implemented, success
from ..security import require_role

bp = Blueprint("reports", __name__, url_prefix="/api/stock-reports")

REPORT_STATUSES = ("in_stoc", "lipsa")
REPORTER_ROLES = ("pacient", "farmacist")
COOLDOWN_MINUTES = 15
PHARMACIST_CONFIDENCE = Decimal("1.00")
PATIENT_WEIGHT = Decimal("0.60")

# minutele ramase pana la urmatorul raport permis, sau NULL daca nu exista unul recent
COOLDOWN_SQL = text("""
    select ceil(extract(epoch from (max(created_at) + make_interval(mins => :minutes) - now())) / 60)
    from stock_reports
    where user_id = :user_id
      and pharmacy_id = :pharmacy_id
      and medication_id = :medication_id
      and created_at > now() - make_interval(mins => :minutes)
""")

# blocheaza perechea (utilizator, farmacie, medicament) pana la finalul tranzactiei
LOCK_SQL = text("select pg_advisory_xact_lock(hashtextextended(:key, 0))")

def _read_json_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None

def _is_positive_int(value):
    return type(value) is int and value > 0

def _validate_report(body):
    pharmacy_id = body.get("pharmacy_id")
    medication_id = body.get("medication_id")
    status = body.get("status")

    if not _is_positive_int(pharmacy_id):
        return None, "pharmacy_id trebuie sa fie un numar intreg pozitiv"
    if not _is_positive_int(medication_id):
        return None, "medication_id trebuie sa fie un numar intreg pozitiv"
    if status not in REPORT_STATUSES:
        return None, "Statusul trebuie sa fie 'in_stoc' sau 'lipsa'"

    return {"pharmacy_id": pharmacy_id, "medication_id": medication_id, "status": status}, None

def _source_and_confidence(user, pharmacy_id):
    if user.role == "farmacist" and user.is_verified and user.pharmacy_id == pharmacy_id:
        return "farmacist", PHARMACIST_CONFIDENCE
    confidence = (PATIENT_WEIGHT * user.reputation).quantize(Decimal("0.01"))
    return "pacient", confidence

class ReportRejected(Exception):
    """Raportul nu poate fi salvat acum (de exemplu, limita de 15 minute)."""

    def __init__(self, message, status_code):
        super().__init__(message)
        self.message = message
        self.status_code = status_code

def save_report(user, pharmacy_id, medication_id, status):
    """Salveaza un raport cu toate regulile (T10, T17-T19) si il anunta clientilor.

    Farmacia si medicamentul trebuie sa existe deja. Intoarce (raport, review) sau
    arunca ReportRejected.
    """
    params = {
        "user_id": user.id,
        "pharmacy_id": pharmacy_id,
        "medication_id": medication_id,
        "minutes": COOLDOWN_MINUTES,
    }
    lock_key = f"stock_report:{user.id}:{pharmacy_id}:{medication_id}"
    db.session.execute(LOCK_SQL, {"key": lock_key})

    wait_minutes = db.session.scalar(COOLDOWN_SQL, params)
    if wait_minutes is not None:
        db.session.rollback()
        minutes = max(int(wait_minutes), 1)
        raise ReportRejected(
            "Ai raportat deja acest medicament la aceasta farmacie. "
            f"Poti trimite un raport nou peste {minutes} min.",
            429,
        )

    source, confidence = _source_and_confidence(user, pharmacy_id)
    report = StockReport(
        pharmacy_id=pharmacy_id,
        medication_id=medication_id,
        user_id=user.id,
        status=status,
        source=source,
        base_confidence=confidence,
    )
    db.session.add(report)

    # flush: raportul primeste id, dar tranzactia ramane deschisa
    db.session.flush()
    review = review_reports(report) if source == "farmacist" else None
    # noua clasa ajunge la clienti prin stock_update, jobul T19 nu o mai anunta o data
    remember_current_state(report.pharmacy_id, report.medication_id)
    db.session.commit()

    # raportul e salvat; o problema la trimiterea live nu trebuie sa-l anuleze
    try:
        emit_stock_update(report)
    except Exception:
        db.session.rollback()
        current_app.logger.exception("stock_update nu a putut fi trimis")

    return report, review

@bp.post("")
@require_role(*REPORTER_ROLES)
def create_report():
    body = _read_json_body()
    if body is None:
        return error("Corpul cererii trebuie sa fie un obiect JSON", 400)

    data, message = _validate_report(body)
    if message:
        return error(message, 400)

    if db.session.get(Pharmacy, data["pharmacy_id"]) is None:
        return error("Farmacia nu a fost gasita", 404)
    if db.session.get(Medication, data["medication_id"]) is None:
        return error("Medicamentul nu a fost gasit", 404)

    try:
        report, review = save_report(
            g.current_user, data["pharmacy_id"], data["medication_id"], data["status"]
        )
    except ReportRejected as rejected:
        return error(rejected.message, rejected.status_code)

    result = report.to_dict()
    if review is not None:
        result["review"] = review
    return success(result, 201)

@bp.get("")
def list_reports():
    return not_implemented("Lista rapoartelor")