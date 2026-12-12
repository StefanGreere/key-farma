"""Administrare (T20): verificarea farmacistilor, moderarea rapoartelor, catalogul.

Toate rutele cer rolul admin. Un cont devine admin doar din linia de comanda:
flask --app app promote-admin <email>
"""

import click
from flask import Blueprint, current_app, request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..freshness_job import remember_current_state
from ..models import Medication, StockReport, User
from ..realtime import emit_stock_update
from ..reputation import MAX_REPUTATION, MIN_REPUTATION, PENALTY
from ..responses import error, success
from ..security import require_role

# cli_group=None: comanda e "flask promote-admin", nu "flask admin promote-admin"
bp = Blueprint("admin", __name__, url_prefix="/api/admin", cli_group=None)

MAX_LIST = 100
MEDICATION_FIELDS = {"name": 120, "dci": 120, "form": 40, "strength": 40}
REQUIRED_MEDICATION_FIELDS = ("name", "dci")


def _read_json_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


def _bool_field(body, name, default):
    value = body.get(name, default)
    if type(value) is not bool:
        return None, error(f"{name} trebuie sa fie true sau false", 400)
    return value, None


# ---------- farmacisti ----------

def _pharmacist_dict(user):
    pharmacy = user.pharmacy
    return {
        **user.to_dict(),
        "is_verified": user.is_verified,
        "created_at": user.created_at.isoformat(),
        "pharmacy": {"id": pharmacy.id, "name": pharmacy.name, "address": pharmacy.address} if pharmacy else None,
    }


@bp.get("/pharmacists")
@require_role("admin")
def list_pharmacists():
    stmt = select(User).where(User.role == "farmacist").order_by(User.created_at.desc()).limit(MAX_LIST)
    verified = request.args.get("verified")
    if verified in ("true", "false"):
        stmt = stmt.where(User.is_verified == (verified == "true"))
    elif verified is not None:
        return error("verified poate fi doar true sau false", 400)
    return success([_pharmacist_dict(user) for user in db.session.scalars(stmt)])


@bp.patch("/users/<uuid:user_id>/verify")
@require_role("admin")
def verify_pharmacist(user_id):
    body = _read_json_body()
    if body is None:
        body = {}
    is_verified, problem = _bool_field(body, "is_verified", True)
    if problem:
        return problem

    user = db.session.get(User, user_id)
    if user is None:
        return error("Utilizatorul nu a fost gasit", 404)
    if user.role != "farmacist":
        return error("Doar conturile de farmacist pot fi verificate", 400)
    if user.pharmacy_id is None:
        return error("Farmacistul nu este legat de nicio farmacie", 400)

    user.is_verified = is_verified
    db.session.commit()
    return success(_pharmacist_dict(user))


# ---------- moderarea rapoartelor ----------

def _flagged_dict(report):
    return {
        **report.to_dict(),
        "pharmacy": {"id": report.pharmacy.id, "name": report.pharmacy.name, "address": report.pharmacy.address},
        "medication": report.medication.to_dict(),
        "user": {
            "id": str(report.user.id),
            "email": report.user.email,
            "full_name": report.user.full_name,
            "reputation": float(report.user.reputation),
        },
    }


@bp.get("/reports/flagged")
@require_role("admin")
def flagged_reports():
    stmt = (
        select(StockReport)
        .where(StockReport.is_flagged)
        .order_by(StockReport.created_at.desc())
        .limit(MAX_LIST)
    )
    return success([_flagged_dict(report) for report in db.session.scalars(stmt)])


@bp.patch("/reports/<int:report_id>")
@require_role("admin")
def moderate_report(report_id):
    """is_flagged: false = raportul era corect: revine in calcul si autorul isi primeste inapoi penalizarea."""
    body = _read_json_body()
    if body is None:
        return error("Corpul cererii trebuie sa fie un obiect JSON", 400)
    if "is_flagged" not in body:
        return error("is_flagged este obligatoriu", 400)
    is_flagged, problem = _bool_field(body, "is_flagged", None)
    if problem:
        return problem

    report = db.session.get(StockReport, report_id)
    if report is None:
        return error("Raportul nu a fost gasit", 404)
    if report.is_flagged == is_flagged:
        return success(_flagged_dict(report))  # nimic de schimbat

    report.is_flagged = is_flagged
    if report.source == "pacient":
        change = -PENALTY if is_flagged else PENALTY
        report.user.reputation = min(MAX_REPUTATION, max(report.user.reputation + change, MIN_REPUTATION))
    db.session.flush()
    remember_current_state(report.pharmacy_id, report.medication_id)
    db.session.commit()

    # starea perechii s-a schimbat: harta celor abonati se actualizeaza
    try:
        emit_stock_update(report)
    except Exception:
        db.session.rollback()
        current_app.logger.exception("stock_update nu a putut fi trimis")

    return success(_flagged_dict(report))


# ---------- catalogul de medicamente ----------

def _validate_medication(body, partial):
    data = {}
    for field, max_length in MEDICATION_FIELDS.items():
        if field not in body:
            if not partial and field in REQUIRED_MEDICATION_FIELDS:
                return None, f"{field} este obligatoriu"
            continue
        value = body[field]
        if value is None and field not in REQUIRED_MEDICATION_FIELDS:
            data[field] = None
            continue
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > max_length:
            return None, f"{field} trebuie sa aiba intre 1 si {max_length} caractere"
        data[field] = value.strip()

    if "rx_required" in body:
        if type(body["rx_required"]) is not bool:
            return None, "rx_required trebuie sa fie true sau false"
        data["rx_required"] = body["rx_required"]

    if partial and not data:
        return None, "Nu exista niciun camp de modificat"
    return data, None


def _save_medication(medication, status_code):
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error("Exista deja un medicament cu aceeasi denumire, forma si concentratie", 409)
    return success(medication.to_dict(), status_code)


@bp.post("/medications")
@require_role("admin")
def create_medication():
    body = _read_json_body()
    if body is None:
        return error("Corpul cererii trebuie sa fie un obiect JSON", 400)
    data, message = _validate_medication(body, partial=False)
    if message:
        return error(message, 400)

    medication = Medication(**data)
    db.session.add(medication)
    return _save_medication(medication, 201)


@bp.patch("/medications/<int:medication_id>")
@require_role("admin")
def update_medication(medication_id):
    body = _read_json_body()
    if body is None:
        return error("Corpul cererii trebuie sa fie un obiect JSON", 400)
    medication = db.session.get(Medication, medication_id)
    if medication is None:
        return error("Medicamentul nu a fost gasit", 404)
    data, message = _validate_medication(body, partial=True)
    if message:
        return error(message, 400)

    for field, value in data.items():
        setattr(medication, field, value)
    return _save_medication(medication, 200)


# ---------- linia de comanda ----------

@bp.cli.command("promote-admin")
@click.argument("email")
def promote_admin(email):
    """Transforma un cont existent in administrator."""
    user = db.session.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise click.ClickException(f"Nu exista niciun cont cu emailul {email}")
    user.role = "admin"
    user.pharmacy_id = None
    db.session.commit()
    click.echo(f"{user.email} este acum administrator.")
