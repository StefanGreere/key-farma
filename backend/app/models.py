import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, Double, ForeignKey, Numeric, String, func, text
from sqlalchemy.dialects.postgresql import ENUM, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .extensions import db

user_role = ENUM("pacient", "farmacist", "admin", name="user_role", create_type=False)
stock_status = ENUM("in_stoc", "lipsa", name="stock_status", create_type=False)
report_source = ENUM("farmacist", "pacient", name="report_source", create_type=False)

class Pharmacy(db.Model):
    __tablename__ = "pharmacies"

    id: Mapped[int] = mapped_column(primary_key=True)
    osm_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    name: Mapped[str] = mapped_column(String(120))
    chain: Mapped[str | None] = mapped_column(String(60))
    address: Mapped[str | None] = mapped_column(String(200))
    opening_hours: Mapped[str | None] = mapped_column(String(120))
    is_nonstop: Mapped[bool] = mapped_column(server_default=text("false"))
    lat: Mapped[float] = mapped_column(Double)
    lon: Mapped[float] = mapped_column(Double)
    arcgis_oid: Mapped[int | None] = mapped_column(unique=True)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "chain": self.chain,
            "address": self.address,
            "opening_hours": self.opening_hours,
            "is_nonstop": self.is_nonstop,
            "lat": self.lat,
            "lon": self.lon,
            "arcgis_oid": self.arcgis_oid,
        }

class Medication(db.Model):
    __tablename__ = "medications"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    dci: Mapped[str] = mapped_column(String(120))
    form: Mapped[str | None] = mapped_column(String(40))
    strength: Mapped[str | None] = mapped_column(String(40))
    rx_required: Mapped[bool] = mapped_column(server_default=text("false"))

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "dci": self.dci,
            "form": self.form,
            "strength": self.strength,
            "rx_required": self.rx_required,
        }

class User(db.Model):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    email: Mapped[str] = mapped_column(String(120), unique=True)
    password_hash: Mapped[str] = mapped_column(String(72))
    full_name: Mapped[str | None] = mapped_column(String(80))
    role: Mapped[str] = mapped_column(user_role, server_default=text("'pacient'"))
    pharmacy_id: Mapped[int | None] = mapped_column(
        ForeignKey("pharmacies.id", ondelete="SET NULL")
    )
    is_verified: Mapped[bool] = mapped_column(server_default=text("false"))
    reputation: Mapped[Decimal] = mapped_column(Numeric(3, 2), server_default=text("1.00"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    pharmacy: Mapped[Pharmacy | None] = relationship()

    def to_dict(self):
        # fara password_hash, nu trimitem niciodata hash-ul catre client
        return {
            "id": str(self.id),
            "email": self.email,
            "full_name": self.full_name,
            "role": self.role,
            "pharmacy_id": self.pharmacy_id,
            "reputation": float(self.reputation),
        }

class StockReport(db.Model):
    __tablename__ = "stock_reports"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    pharmacy_id: Mapped[int] = mapped_column(ForeignKey("pharmacies.id"))
    medication_id: Mapped[int] = mapped_column(ForeignKey("medications.id"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(stock_status)
    source: Mapped[str] = mapped_column(report_source)
    base_confidence: Mapped[Decimal] = mapped_column(Numeric(3, 2))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    is_flagged: Mapped[bool] = mapped_column(server_default=text("false"))

    pharmacy: Mapped[Pharmacy] = relationship()
    medication: Mapped[Medication] = relationship()
    user: Mapped[User] = relationship()

    def to_dict(self):
        return {
            "id": self.id,
            "pharmacy_id": self.pharmacy_id,
            "medication_id": self.medication_id,
            "status": self.status,
            "source": self.source,
            "base_confidence": float(self.base_confidence),
            "created_at": self.created_at.isoformat(),
            "is_flagged": self.is_flagged,
        }

class StockCurrent(db.Model):
    # view-ul v_stock_current (backend/sql/views.sql); doar pentru citire
    __tablename__ = "v_stock_current"

    pharmacy_id: Mapped[int] = mapped_column(primary_key=True)
    medication_id: Mapped[int] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(stock_status)
    freshness_class: Mapped[str] = mapped_column(String(20))
    confidence: Mapped[Decimal] = mapped_column(Numeric(3, 2))
    is_pharmacist_confirmed: Mapped[bool]
    last_report_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    report_count: Mapped[int] = mapped_column(BigInteger)

    def to_dict(self):
        return {
            "status": self.status,
            "freshness_class": self.freshness_class,
            "confidence": float(self.confidence),
            "is_pharmacist_confirmed": self.is_pharmacist_confirmed,
            "last_report_at": self.last_report_at.isoformat(),
            "report_count": self.report_count,
        }