import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

import bcrypt
import jwt
from flask import current_app, g, request

from .extensions import db
from .models import User
from .responses import error

JWT_ALGORITHM = "HS256"
MAX_PASSWORD_BYTES = 72  # limita algoritmului bcrypt

def hash_password(password):
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def check_password(password, password_hash):
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False

def create_token(user):
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "pharmacy_id": user.pharmacy_id,
        "iat": now,
        "exp": now + timedelta(hours=current_app.config["JWT_EXPIRES_HOURS"]),
    }
    return jwt.encode(payload, current_app.config["JWT_SECRET_KEY"], algorithm=JWT_ALGORITHM)

def decode_token(token):
    return jwt.decode(
        token,
        current_app.config["JWT_SECRET_KEY"],
        algorithms=[JWT_ALGORITHM],
        options={"require": ["sub", "exp"]},
    )

def require_auth(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        scheme, _, token = request.headers.get("Authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not token:
            return error("Autentificare necesara", 401)
        try:
            user_id = uuid.UUID(decode_token(token)["sub"])
        except (jwt.InvalidTokenError, ValueError):
            return error("Token invalid sau expirat", 401)

        user = db.session.get(User, user_id)
        if user is None:
            return error("Token invalid sau expirat", 401)

        g.current_user = user
        return view(*args, **kwargs)

    return wrapper

def require_role(*roles):
    def decorator(view):
        @wraps(view)
        @require_auth
        def wrapper(*args, **kwargs):
            if g.current_user.role not in roles:
                return error("Acces interzis", 403)
            return view(*args, **kwargs)

        return wrapper

    return decorator