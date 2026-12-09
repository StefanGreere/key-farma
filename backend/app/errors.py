from werkzeug.exceptions import HTTPException

from .extensions import db
from .responses import error

MESSAGES = {
    400: "Cerere invalida",
    401: "Autentificare necesara",
    403: "Acces interzis",
    404: "Resursa nu a fost gasita",
    405: "Metoda HTTP nu este permisa pentru aceasta ruta",
    409: "Conflict cu datele existente",
    413: "Cererea este prea mare",
    415: "Tip de continut nesuportat",
    500: "Eroare interna a serverului",
}

def register_error_handlers(app):
    @app.errorhandler(HTTPException)
    def handle_http_error(exc):
        return error(MESSAGES.get(exc.code, exc.name), exc.code)

    @app.errorhandler(Exception)
    def handle_unexpected_error(exc):
        db.session.rollback()
        app.logger.exception("Eroare neasteptata")
        return error(MESSAGES[500], 500)