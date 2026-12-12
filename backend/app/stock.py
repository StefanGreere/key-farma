from .extensions import db
from .models import StockCurrent

UNKNOWN_CLASS = "necunoscut"


def stock_properties(stock):
    # starea unei perechi (farmacie, medicament); fara rapoarte recente = "necunoscut"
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


def current_stock(pharmacy_id, medication_id):
    stock = db.session.get(StockCurrent, (pharmacy_id, medication_id))
    return stock_properties(stock)
