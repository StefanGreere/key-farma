"""Configurarea testelor backend (T20).

Testele ruleaza pe baza de date din backend/.env, dar fiecare test se desfasoara intr-o
tranzactie care e anulata (rollback) la final: nimic din ce scrie un test nu ramane in
baza. Commit-urile din cod devin savepoint-uri in interiorul acestei tranzactii.
"""

import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import scoped_session, sessionmaker

from app import create_app
from app.config import Config
from app.extensions import db
from app.models import Medication, Pharmacy, StockCurrent, StockReport, User
from app.security import create_token


class PytestConfig(Config):
    TESTING = True
    SCHEDULER_ENABLED = False


@pytest.fixture(scope="session")
def app():
    if not Config.SQLALCHEMY_DATABASE_URI:
        pytest.skip("DATABASE_URL lipseste din backend/.env")
    return create_app(PytestConfig)


@pytest.fixture(autouse=True)
def db_session(app):
    with app.app_context():
        connection = db.engine.connect()
        transaction = connection.begin()
        original_session = db.session
        # sesiune legata de conexiunea noastra; commit() = savepoint, nu commit real
        db.session = scoped_session(
            sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
        )
        try:
            yield db.session
        finally:
            db.session.remove()
            db.session = original_session
            transaction.rollback()
            connection.close()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def make_pharmacy():
    def _make(lat=44.40, lon=26.10):
        pharmacy = Pharmacy(name=f"PYTEST Farmacia {uuid.uuid4().hex[:6]}", lat=lat, lon=lon, is_nonstop=False)
        db.session.add(pharmacy)
        db.session.flush()
        return pharmacy

    return _make


@pytest.fixture
def pharmacy(make_pharmacy):
    return make_pharmacy()


@pytest.fixture
def medication():
    medication = Medication(name=f"PYTEST Medicament {uuid.uuid4().hex[:6]}", dci="pytest", rx_required=False)
    db.session.add(medication)
    db.session.flush()
    return medication


@pytest.fixture
def make_user():
    def _make(role="pacient", reputation="1.00", pharmacy=None, verified=False):
        user = User(
            email=f"pytest-{uuid.uuid4().hex[:10]}@keyfarma.test",
            password_hash="nu-se-foloseste-in-teste",
            full_name="PYTEST",
            role=role,
            pharmacy_id=pharmacy.id if pharmacy else None,
            is_verified=verified,
            reputation=Decimal(reputation),
        )
        db.session.add(user)
        db.session.flush()
        return user

    return _make


@pytest.fixture
def auth():
    def _header(user):
        return {"Authorization": f"Bearer {create_token(user)}"}

    return _header


@pytest.fixture
def add_report():
    def _add(user, pharmacy, medication, status, hours_ago=0.0, source="pacient", confidence="0.60", flagged=False):
        report = StockReport(
            pharmacy_id=pharmacy.id,
            medication_id=medication.id,
            user_id=user.id,
            status=status,
            source=source,
            base_confidence=Decimal(confidence),
            created_at=func.now() - timedelta(hours=hours_ago),
            is_flagged=flagged,
        )
        db.session.add(report)
        db.session.flush()
        return report

    return _add


@pytest.fixture
def stock_of():
    """Randul din v_stock_current pentru pereche, citit din nou din baza (sau None)."""
    def _get(pharmacy, medication):
        stmt = (
            select(StockCurrent)
            .where(StockCurrent.pharmacy_id == pharmacy.id, StockCurrent.medication_id == medication.id)
            .execution_options(populate_existing=True)
        )
        return db.session.scalars(stmt).one_or_none()

    return _get


def reload(obj):
    db.session.expire_all()
    db.session.refresh(obj)
    return obj
