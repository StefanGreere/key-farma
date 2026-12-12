"""API-ul de administrare (T20)."""

import pytest

from conftest import reload


@pytest.fixture
def admin(make_user):
    return make_user(role="admin")


@pytest.mark.parametrize(
    "method, url",
    [
        ("get", "/api/admin/pharmacists"),
        ("get", "/api/admin/reports/flagged"),
        ("post", "/api/admin/medications"),
    ],
)
def test_rutele_de_admin_cer_rolul_admin(client, auth, make_user, method, url):
    assert getattr(client, method)(url).status_code == 401
    assert getattr(client, method)(url, headers=auth(make_user())).status_code == 403
    pharmacist = make_user(role="farmacist")
    assert getattr(client, method)(url, headers=auth(pharmacist)).status_code == 403


def test_verificarea_farmacistului(client, auth, admin, make_user, pharmacy):
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy)

    response = client.patch(f"/api/admin/users/{pharmacist.id}/verify", headers=auth(admin))
    assert response.status_code == 200
    assert response.get_json()["data"]["is_verified"] is True
    assert reload(pharmacist).is_verified

    listed = client.get("/api/admin/pharmacists?verified=true", headers=auth(admin)).get_json()["data"]
    assert str(pharmacist.id) in [p["id"] for p in listed]

    response = client.patch(
        f"/api/admin/users/{pharmacist.id}/verify", json={"is_verified": False}, headers=auth(admin)
    )
    assert response.get_json()["data"]["is_verified"] is False


def test_doar_farmacistii_pot_fi_verificati(client, auth, admin, make_user):
    patient = make_user()
    response = client.patch(f"/api/admin/users/{patient.id}/verify", headers=auth(admin))
    assert response.status_code == 400


def test_moderarea_repune_raportul_si_reputatia(client, auth, admin, make_user, pharmacy, medication,
                                                 add_report, stock_of):
    patient = make_user(reputation="0.70")
    report = add_report(patient, pharmacy, medication, "in_stoc", hours_ago=1, flagged=True)
    assert stock_of(pharmacy, medication) is None

    flagged = client.get("/api/admin/reports/flagged", headers=auth(admin)).get_json()["data"]
    item = next(r for r in flagged if r["id"] == report.id)
    assert item["user"]["email"] == patient.email
    assert item["medication"]["id"] == medication.id

    response = client.patch(f"/api/admin/reports/{report.id}", json={"is_flagged": False}, headers=auth(admin))

    assert response.status_code == 200
    assert not reload(report).is_flagged
    assert float(reload(patient).reputation) == 0.80  # penalizarea de 0.10 e anulata
    assert stock_of(pharmacy, medication).freshness_class == "confirmat"


def test_moderarea_valideaza_corpul(client, auth, admin):
    assert client.patch("/api/admin/reports/1", json={}, headers=auth(admin)).status_code == 400
    assert client.patch("/api/admin/reports/1", json={"is_flagged": "nu"}, headers=auth(admin)).status_code == 400
    assert client.patch("/api/admin/reports/999999999", json={"is_flagged": False},
                        headers=auth(admin)).status_code == 404


def test_catalogul_de_medicamente(client, auth, admin):
    body = {"name": "PYTEST Catalog", "dci": "pytestina", "form": "comprimate", "strength": "10 mg"}

    created = client.post("/api/admin/medications", json=body, headers=auth(admin))
    assert created.status_code == 201
    medication = created.get_json()["data"]
    assert medication["rx_required"] is False

    duplicate = client.post("/api/admin/medications", json={**body, "name": "pytest catalog"}, headers=auth(admin))
    assert duplicate.status_code == 409  # aceeasi denumire (fara diferente de litere), forma si concentratie

    updated = client.patch(f"/api/admin/medications/{medication['id']}",
                           json={"strength": "20 mg", "rx_required": True}, headers=auth(admin))
    assert updated.status_code == 200
    assert updated.get_json()["data"]["strength"] == "20 mg"
    assert updated.get_json()["data"]["rx_required"] is True

    found = client.get("/api/medications?q=pytestina").get_json()["data"]
    assert [m["id"] for m in found] == [medication["id"]]


@pytest.mark.parametrize(
    "body",
    [
        {"dci": "fara nume"},
        {"name": "", "dci": "x"},
        {"name": "x" * 121, "dci": "x"},
        {"name": "Ok", "dci": "x", "rx_required": "da"},
    ],
)
def test_catalogul_respinge_date_invalide(client, auth, admin, body):
    assert client.post("/api/admin/medications", json=body, headers=auth(admin)).status_code == 400


def test_editarea_unui_medicament_inexistent(client, auth, admin):
    response = client.patch("/api/admin/medications/999999999", json={"name": "X"}, headers=auth(admin))
    assert response.status_code == 404
