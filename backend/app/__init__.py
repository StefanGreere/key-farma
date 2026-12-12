from flask import Flask
from flask_cors import CORS
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from . import models
from . import realtime  # noqa: F401  (inregistreaza evenimentele Socket.IO)
from .config import Config
from .errors import register_error_handlers
from .extensions import db, socketio
from .freshness_job import init_freshness_job
from .responses import error, success
from .routes import register_blueprints

def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)
    app.json.sort_keys = False

    if not app.config["SQLALCHEMY_DATABASE_URI"]:
        raise RuntimeError("DATABASE_URL lipseste din backend/.env")

    db.init_app(app)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})
    socketio.init_app(app, cors_allowed_origins=app.config["CORS_ORIGINS"])
    register_blueprints(app)
    register_error_handlers(app)
    init_freshness_job(app)

    @app.get("/api/health")
    def health():
        try:
            db.session.execute(text("select 1"))
        except SQLAlchemyError:
            db.session.rollback()
            app.logger.exception("Health check: baza de date nu raspunde")
            return error("Baza de date nu raspunde", 503)
        return success({"service": "key-farma-api", "database": "ok"})

    return app