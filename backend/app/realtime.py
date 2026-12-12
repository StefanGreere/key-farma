"""Canalul de timp real (T17): Flask-SocketIO.

Fiecare client se aboneaza la medicamentul pe care il cauta, adica intra in
camera "medication:<id>". Serverul trimite in acea camera:
- stock_update: imediat dupa un raport nou (POST /api/stock-reports);
- freshness_changed: din jobul de degradare (T19), cand clasa unor farmacii se schimba.

Conexiunea fara token e permisa (vizitatorii vad si ei harta live). Daca se trimite
un token, el trebuie sa fie valid; altfel conexiunea e refuzata.
"""

import uuid

import jwt
from flask import current_app, request
from flask_socketio import ConnectionRefusedError, join_room, leave_room, rooms

from .extensions import db, socketio
from .models import Medication, User
from .security import decode_token
from .stock import current_stock

MEDICATION_ROOM_PREFIX = "medication:"


def medication_room(medication_id):
    return f"{MEDICATION_ROOM_PREFIX}{medication_id}"


def _ack_error(message):
    return {"status": "error", "error": message}


def _user_from_token(token):
    try:
        user_id = uuid.UUID(decode_token(token)["sub"])
    except (jwt.InvalidTokenError, ValueError, KeyError):
        return None
    return db.session.get(User, user_id)


@socketio.on("connect")
def on_connect(auth=None):
    token = auth.get("token") if isinstance(auth, dict) else None
    if not token:
        return  # vizitator

    user = _user_from_token(token)
    if user is None:
        raise ConnectionRefusedError("Token invalid sau expirat")
    # camera personala, pentru notificari catre un singur utilizator
    join_room(f"user:{user.id}")
    current_app.logger.info("Socket %s conectat ca %s (%s)", request.sid, user.email, user.role)


def _leave_medication_rooms():
    for room in rooms():
        if room.startswith(MEDICATION_ROOM_PREFIX):
            leave_room(room)


@socketio.on("subscribe")
def on_subscribe(data):
    medication_id = data.get("medication_id") if isinstance(data, dict) else None
    if type(medication_id) is not int or medication_id <= 0:
        return _ack_error("medication_id trebuie sa fie un numar intreg pozitiv")
    if db.session.get(Medication, medication_id) is None:
        return _ack_error("Medicamentul nu a fost gasit")

    # un client urmareste un singur medicament: cel cautat acum
    _leave_medication_rooms()
    join_room(medication_room(medication_id))
    return {"status": "success", "data": {"medication_id": medication_id}}


@socketio.on("unsubscribe")
def on_unsubscribe(data=None):
    _leave_medication_rooms()
    return {"status": "success", "data": None}


def emit_stock_update(report):
    """Trimite starea noua a perechii (farmacie, medicament) dupa un raport salvat."""
    payload = {
        "pharmacy_id": report.pharmacy_id,
        "medication_id": report.medication_id,
        **current_stock(report.pharmacy_id, report.medication_id),
        "report": {
            "status": report.status,
            "source": report.source,
            "created_at": report.created_at.isoformat(),
        },
    }
    socketio.emit("stock_update", payload, to=medication_room(report.medication_id))


def emit_freshness_changed(medication_id, changes):
    """Folosita de jobul T19: changes = [{"pharmacy_id": ..., "freshness_class": ..., ...}]."""
    if changes:
        socketio.emit(
            "freshness_changed",
            {"medication_id": medication_id, "changes": changes},
            to=medication_room(medication_id),
        )
