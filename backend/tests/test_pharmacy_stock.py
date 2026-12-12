"""Stocul farmaciei gestionat de farmacist (T21)."""

import pytest

from app.extensions import db
from app.models import Medication
from conftest import reload


def _url(pharmacy_id):
    return f"/api/pharmacies/{pharmacy_id}/stock"


@pytest.fixture
def pharmacist(make_user, pharmacy):
    return make_user(role="farmacist", pharmacy=pharmacy, verified=True)


@pytest.fixture
def other_medication():
    medication = Medication(name="PYTEST Al doilea medicament", dci="pytest", rx_required=False)
    db.session.add(medication)
    db.session.flush()
    return medication


def test_farmacistul_vede_stocul_farmaciei_lui(client, auth, make_user, pharmacist, pharmacy, medication, add_report):
    add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=1)

    response = client.get(_url(pharmacy.id), headers=auth(pharmacist))

    assert response.status_code == 200
    rows = response.get_json()["data"]
    assert [row["medication"]["id"] for row in rows] == [medication.id]
    assert rows[0]["freshness_class"] == "confirmat"
    assert rows[0]["report_count"] == 1


def test_salvarea_in_bloc_creeaza_confirmari_oficiale(client, auth, pharmacist, pharmacy, medication,
                                                     other_medication, stock_of):
    items = [
        {"medication_id": medication.id, "status": "in_stoc"},
        {"medication_id": other_medication.id, "status": "lipsa"},
    ]

    response = client.put(_url(pharmacy.id), json={"items": items}, headers=auth(pharmacist))

    assert response.status_code == 200
    data = response.get_json()["data"]
    assert data["skipped"] == []
    assert [report["source"] for report in data["saved"]] == ["farmacist", "farmacist"]
    assert stock_of(pharmacy, medication).freshness_class == "confirmat"
    missing = stock_of(pharmacy, other_medication)
    assert missing.freshness_class == "lipsa"
    assert missing.is_pharmacist_confirmed


def test_randul_raportat_recent_e_sarit_iar_celelalte_se_salveaza(client, auth, pharmacist, pharmacy, medication,
                                                                  other_medication):
    first = [{"medication_id": medication.id, "status": "in_stoc"}]
    assert client.put(_url(pharmacy.id), json={"items": first}, headers=auth(pharmacist)).status_code == 200

    second = [
        {"medication_id": medication.id, "status": "lipsa"},
        {"medication_id": other_medication.id, "status": "in_stoc"},
    ]
    data = client.put(_url(pharmacy.id), json={"items": second}, headers=auth(pharmacist)).get_json()["data"]

    assert [report["medication_id"] for report in data["saved"]] == [other_medication.id]
    assert data["skipped"][0]["medication_id"] == medication.id
    assert "15 min" in data["skipped"][0]["error"]


def test_salvarea_in_bloc_judeca_si_reputatia(client, auth, make_user, pharmacist, pharmacy, medication, add_report):
    wrong = make_user(reputation="0.80")
    add_report(wrong, pharmacy, medication, "lipsa", hours_ago=1)

    items = [{"medication_id": medication.id, "status": "in_stoc"}]
    data = client.put(_url(pharmacy.id), json={"items": items}, headers=auth(pharmacist)).get_json()["data"]

    assert data["saved"][0]["review"]["flagged"] == 1
    assert float(reload(wrong).reputation) == 0.70


def test_accesul_e_doar_pentru_farmacistul_verificat_al_farmaciei(client, auth, make_user, make_pharmacy,
                                                                   pharmacy, medication):
    url = _url(pharmacy.id)
    items = {"items": [{"medication_id": medication.id, "status": "in_stoc"}]}
    other_pharmacist = make_user(role="farmacist", pharmacy=make_pharmacy(), verified=True)
    unverified = make_user(role="farmacist", pharmacy=pharmacy, verified=False)

    assert client.get(url).status_code == 401
    assert client.get(url, headers=auth(make_user())).status_code == 403
    assert client.get(url, headers=auth(other_pharmacist)).status_code == 403
    assert client.put(url, json=items, headers=auth(other_pharmacist)).status_code == 403
    response = client.put(url, json=items, headers=auth(unverified))
    assert response.status_code == 403
    assert "verificat" in response.get_json()["error"]


def test_farmacia_inexistenta(client, auth, pharmacist):
    assert client.get(_url(999999999), headers=auth(pharmacist)).status_code == 404


@pytest.mark.parametrize(
    "make_body",
    [
        lambda m: {},
        lambda m: {"items": []},
        lambda m: {"items": [{"medication_id": str(m.id), "status": "in_stoc"}]},
        lambda m: {"items": [{"medication_id": m.id, "status": "poate"}]},
        lambda m: {"items": [{"medication_id": m.id, "status": "in_stoc"}, {"medication_id": m.id, "status": "lipsa"}]},
        lambda m: {"items": [{"medication_id": 999999999, "status": "in_stoc"}]},
    ],
)
def test_lista_invalida_nu_salveaza_nimic(client, auth, pharmacist, pharmacy, medication, stock_of, make_body):
    response = client.put(_url(pharmacy.id), json=make_body(medication), headers=auth(pharmacist))

    assert response.status_code == 400
    assert stock_of(pharmacy, medication) is None
