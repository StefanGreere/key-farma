import re

from flask import Blueprint, g, request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import Pharmacy, User
from ..responses import error, success
from ..security import (
    MAX_PASSWORD_BYTES,
    check_password,
    create_token,
    hash_password,
    require_auth,
)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
SELF_REGISTER_ROLES = ("pacient", "farmacist")
_DUMMY_HASH = hash_password("parola-fictiva-pentru-timp-constant")

def _read_json_body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None

def _validate_register(body):
    email = str(body.get("email") or "").strip().lower()
    password = body.get("password")
    full_name = str(body.get("full_name") or "").strip()
    role = body.get("role") or "pacient"
    pharmacy_oid = body.get("pharmacy_arcgis_oid")

    if len(email) > 120 or not EMAIL_RE.match(email):
        return None, "Adresa de email este invalida"
    if not isinstance(password, str) or len(password) < 8:
        return None, "Parola trebuie sa aiba cel putin 8 caractere"
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        return None, "Parola este prea lunga (maxim 72 de octeti)"
    if not full_name or len(full_name) > 80:
        return None, "Numele trebuie sa aiba intre 1 si 80 de caractere"
    if role not in SELF_REGISTER_ROLES:
        return None, "Rol invalid"
    if role == "farmacist" and (type(pharmacy_oid) is not int):
        return None, "Farmacistul trebuie sa aleaga o farmacie"

    return {
        "email": email,
        "password": password,
        "full_name": full_name,
        "role": role,
        "pharmacy_oid": pharmacy_oid if role == "farmacist" else None,
    }, None

@bp.post("/register")
def register():
    body = _read_json_body()
    if body is None:
        return error("Corpul cererii trebuie sa fie un obiect JSON", 400)

    data, message = _validate_register(body)
    if message:
        return error(message, 400)

    if db.session.scalar(select(User.id).where(User.email == data["email"])):
        return error("Exista deja un cont cu acest email", 409)

    pharmacy_id = None
    if data["pharmacy_oid"] is not None:
        pharmacy = db.session.scalar(
            select(Pharmacy).where(Pharmacy.arcgis_oid == data["pharmacy_oid"])
        )
        if pharmacy is None:
            return error("Farmacia selectata nu exista", 400)
        pharmacy_id = pharmacy.id

    user = User(
        email=data["email"],
        password_hash=hash_password(data["password"]),
        full_name=data["full_name"],
        role=data["role"],
        pharmacy_id=pharmacy_id,
        is_verified=False,
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error("Exista deja un cont cu acest email", 409)

    return success(user.to_dict(), 201)

@bp.post("/login")
def login():
    body = _read_json_body()
    if body is None:
        return error("Body-ul cererii trebuie sa fie un obiect JSON", 400)

    email = str(body.get("email") or "").strip().lower()
    password = body.get("password")
    if not email or not isinstance(password, str) or not password:
        return error("Emailul si parola sunt obligatorii", 400)

    user = db.session.scalar(select(User).where(User.email == email))
    if user is None:
        check_password(password, _DUMMY_HASH)
        return error("Email sau parola incorecta", 401)
    if not check_password(password, user.password_hash):
        return error("Email sau parola incorecta", 401)

    return success({"token": create_token(user), "user": user.to_dict()})

@bp.get("/me")
@require_auth
def me():
    return success(g.current_user.to_dict())