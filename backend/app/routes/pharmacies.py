import math

from flask import Blueprint, request
from sqlalchemy import and_, func, select

from ..extensions import db
from ..models import Medication, Pharmacy, StockCurrent
from ..responses import error, success

bp = Blueprint("pharmacies", __name__, url_prefix="/api/pharmacies")

FRESHNESS_CLASSES = ("confirmat", "recent", "incert", "lipsa", "necunoscut")
IN_STOCK_CLASSES = ("confirmat", "recent", "incert")
UNKNOWN_CLASS = "necunoscut"
EARTH_RADIUS_KM = 6371.0
DEFAULT_NEAREST = 3
MAX_NEAREST = 20

def _parse_medication_id():
    medication_id = request.args.get("medication_id", type=int)
    if medication_id is None or medication_id <= 0:
        return None, error("medication_id este obligatoriu si trebuie sa fie un numar intreg pozitiv", 400)
    if db.session.get(Medication, medication_id) is None:
        return None, error("Medicamentul nu a fost gasit", 404)
    return medication_id, None

def _parse_freshness(allowed):
    raw = request.args.get("freshness", "").strip()
    if not raw:
        return list(allowed), None
    values = [value.strip() for value in raw.split(",") if value.strip()]
    invalid = [value for value in values if value not in allowed]
    if not values or invalid:
        return None, error(f"freshness poate contine doar: {', '.join(allowed)}", 400)
    return values, None

def _parse_coordinate(name, limit):
    value = request.args.get(name, type=float)
    if value is None or not math.isfinite(value) or abs(value) > limit:
        return None, error(f"{name} trebuie sa fie un numar intre -{limit} si {limit}", 400)
    return value, None

def _stock_properties(stock):
    if stock is None:
        return {
            "status": None,
            "freshness_class": UNKNOWN_CLASS,
            "confidence": None,
            "is_pharmacist_confirmed": False,
            "last_report_at": None,
            "report_count": 0,
        }
    return stock.to_dict()

def _feature(pharmacy, stock):
    properties = {**pharmacy.to_dict(), **_stock_properties(stock)}
    del properties["lat"], properties["lon"]
    return {
        "type": "Feature",
        "id": pharmacy.id,
        "geometry": {"type": "Point", "coordinates": [pharmacy.lon, pharmacy.lat]},
        "properties": properties,
    }

def _haversine_km(lat, lon):
    # distanta pe sfera dintre punctul (lat, lon) si fiecare farmacie, in km
    d_lat = func.radians(Pharmacy.lat - lat)
    d_lon = func.radians(Pharmacy.lon - lon)
    a = (
        func.power(func.sin(d_lat / 2), 2)
        + func.cos(func.radians(lat)) * func.cos(func.radians(Pharmacy.lat))
        * func.power(func.sin(d_lon / 2), 2)
    )
    return 2 * EARTH_RADIUS_KM * func.asin(func.least(1.0, func.sqrt(a)))

@bp.get("")
def list_pharmacies():
    medication_id, problem = _parse_medication_id()
    if problem:
        return problem
    classes, problem = _parse_freshness(FRESHNESS_CLASSES)
    if problem:
        return problem

    freshness = func.coalesce(StockCurrent.freshness_class, UNKNOWN_CLASS)
    stmt = (
        select(Pharmacy, StockCurrent)
        .outerjoin(
            StockCurrent,
            and_(
                StockCurrent.pharmacy_id == Pharmacy.id,
                StockCurrent.medication_id == medication_id,
            ),
        )
        .where(freshness.in_(classes))
        .order_by(Pharmacy.id)
    )
    rows = db.session.execute(stmt).all()
    return success({
        "type": "FeatureCollection",
        "features": [_feature(pharmacy, stock) for pharmacy, stock in rows],
    })

@bp.get("/nearest")
def nearest_pharmacies():
    medication_id, problem = _parse_medication_id()
    if problem:
        return problem
    lat, problem = _parse_coordinate("lat", 90)
    if problem:
        return problem
    lon, problem = _parse_coordinate("lon", 180)
    if problem:
        return problem
    classes, problem = _parse_freshness(IN_STOCK_CLASSES)
    if problem:
        return problem

    limit = request.args.get("limit", DEFAULT_NEAREST, type=int)
    limit = max(1, min(limit, MAX_NEAREST))
    
    distance = _haversine_km(lat, lon).label("distance_km")
    stmt = (
        select(Pharmacy, StockCurrent, distance)
        .join(
            StockCurrent,
            and_(
                StockCurrent.pharmacy_id == Pharmacy.id,
                StockCurrent.medication_id == medication_id,
            ),
        )
        .where(StockCurrent.status == "in_stoc", StockCurrent.freshness_class.in_(classes))
        .order_by(distance)
        .limit(limit)
    )
    rows = db.session.execute(stmt).all()
    return success([
        {**pharmacy.to_dict(), **stock.to_dict(), "distance_km": round(float(km), 2)}
        for pharmacy, stock, km in rows
    ])

@bp.get("/<int:pharmacy_id>")
def get_pharmacy(pharmacy_id):
    pharmacy = db.session.get(Pharmacy, pharmacy_id)
    if pharmacy is None:
        return error("Farmacia nu a fost gasita", 404)
    return success(pharmacy.to_dict())