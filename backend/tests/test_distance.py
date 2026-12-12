"""Calculul distantei (haversine in SQL) si GET /api/pharmacies/nearest (T12)."""

import math

import pytest
from sqlalchemy import select

from app.extensions import db
from app.models import Pharmacy
from app.routes.pharmacies import _haversine_km

KM_PER_DEGREE = 6371 * math.pi / 180  # ~111.19 km pe un grad de meridian


def _distance(pharmacy, lat, lon):
    return db.session.scalar(select(_haversine_km(lat, lon)).where(Pharmacy.id == pharmacy.id))


def test_distanta_pana_la_aceeasi_pozitie_este_zero(make_pharmacy):
    pharmacy = make_pharmacy(lat=44.40, lon=26.10)
    assert _distance(pharmacy, 44.40, 26.10) == pytest.approx(0, abs=1e-6)


def test_un_grad_de_latitudine_are_aproximativ_111_km(make_pharmacy):
    pharmacy = make_pharmacy(lat=44.40, lon=26.10)
    assert _distance(pharmacy, 45.40, 26.10) == pytest.approx(KM_PER_DEGREE, abs=0.01)


def test_un_grad_de_longitudine_e_mai_scurt_la_latitudinea_bucurestiului(make_pharmacy):
    pharmacy = make_pharmacy(lat=44.40, lon=26.10)
    # pe paralela, distanta se inmulteste aproximativ cu cos(latitudine)
    assert _distance(pharmacy, 44.40, 27.10) == pytest.approx(KM_PER_DEGREE * math.cos(math.radians(44.40)), rel=1e-3)


def test_nearest_ordoneaza_dupa_distanta_si_ignora_lipsa(client, make_pharmacy, make_user, medication, add_report):
    near = make_pharmacy(lat=44.400, lon=26.10)
    middle = make_pharmacy(lat=44.410, lon=26.10)
    far = make_pharmacy(lat=44.450, lon=26.10)
    missing = make_pharmacy(lat=44.401, lon=26.10)
    for pharmacy in (far, near, middle):
        add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=0.5)
    add_report(make_user(), missing, medication, "lipsa", hours_ago=0.5)

    response = client.get(f"/api/pharmacies/nearest?medication_id={medication.id}&lat=44.40&lon=26.10&limit=5")

    assert response.status_code == 200
    result = response.get_json()["data"]
    assert [p["id"] for p in result] == [near.id, middle.id, far.id]
    assert result[0]["distance_km"] == 0.0
    assert result[1]["distance_km"] == pytest.approx(0.01 * KM_PER_DEGREE, abs=0.01)


def test_nearest_respecta_filtrul_de_actualitate(client, make_pharmacy, make_user, medication, add_report):
    confirmed = make_pharmacy(lat=44.41, lon=26.10)
    recent = make_pharmacy(lat=44.40, lon=26.10)
    add_report(make_user(), confirmed, medication, "in_stoc", hours_ago=0.5)
    add_report(make_user(), recent, medication, "in_stoc", hours_ago=5)

    response = client.get(
        f"/api/pharmacies/nearest?medication_id={medication.id}&lat=44.40&lon=26.10&freshness=confirmat"
    )

    assert [p["id"] for p in response.get_json()["data"]] == [confirmed.id]


@pytest.mark.parametrize("query", ["lat=95&lon=26", "lat=nan&lon=26", "lat=44.4"])
def test_nearest_respinge_coordonate_invalide(client, medication, query):
    response = client.get(f"/api/pharmacies/nearest?medication_id={medication.id}&{query}")
    assert response.status_code == 400
