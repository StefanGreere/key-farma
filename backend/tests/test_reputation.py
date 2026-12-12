"""Reputatia si rapoartele in conflict (T18), prin POST /api/stock-reports."""

from conftest import reload


def _confirm(client, auth, pharmacist, pharmacy, medication, status="in_stoc"):
    response = client.post(
        "/api/stock-reports",
        json={"pharmacy_id": pharmacy.id, "medication_id": medication.id, "status": status},
        headers=auth(pharmacist),
    )
    assert response.status_code == 201
    return response.get_json()["data"]


def test_confirmarea_judeca_rapoartele_pacientilor(client, auth, make_user, pharmacy, medication, add_report, stock_of):
    right = make_user(reputation="0.80")
    wrong = make_user(reputation="0.80")
    right_report = add_report(right, pharmacy, medication, "in_stoc", hours_ago=1)
    wrong_report = add_report(wrong, pharmacy, medication, "lipsa", hours_ago=1)
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)

    data = _confirm(client, auth, pharmacist, pharmacy, medication)

    assert data["source"] == "farmacist"
    assert data["review"] == {"agreed": 1, "flagged": 1, "users_updated": 2}
    assert float(reload(right).reputation) == 0.82
    assert float(reload(wrong).reputation) == 0.70
    assert not reload(right_report).is_flagged
    assert reload(wrong_report).is_flagged
    assert stock_of(pharmacy, medication).report_count == 2  # raportul marcat nu mai e numarat


def test_reputatia_ramane_intre_0_10_si_1(client, auth, make_user, pharmacy, medication, add_report):
    low = make_user(reputation="0.15")
    high = make_user(reputation="1.00")
    add_report(low, pharmacy, medication, "lipsa", hours_ago=1)
    add_report(high, pharmacy, medication, "in_stoc", hours_ago=1)
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)

    _confirm(client, auth, pharmacist, pharmacy, medication)

    assert float(reload(low).reputation) == 0.10
    assert float(reload(high).reputation) == 1.00


def test_rapoartele_mai_vechi_de_6_ore_nu_sunt_judecate(client, auth, make_user, pharmacy, medication, add_report):
    patient = make_user(reputation="0.80")
    report = add_report(patient, pharmacy, medication, "lipsa", hours_ago=7)
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)

    data = _confirm(client, auth, pharmacist, pharmacy, medication)

    assert data["review"] == {"agreed": 0, "flagged": 0, "users_updated": 0}
    assert float(reload(patient).reputation) == 0.80
    assert not reload(report).is_flagged


def test_un_raport_e_judecat_o_singura_data(client, auth, make_user, pharmacy, medication, add_report):
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)
    other_pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)
    already_judged = add_report(make_user(), pharmacy, medication, "lipsa", hours_ago=3)
    add_report(other_pharmacist, pharmacy, medication, "lipsa", hours_ago=2, source="farmacist", confidence="1.00")
    new_report = add_report(make_user(), pharmacy, medication, "lipsa", hours_ago=1)

    data = _confirm(client, auth, pharmacist, pharmacy, medication)

    # doar raportul de dupa confirmarea anterioara e judecat
    assert data["review"]["flagged"] == 1
    assert not reload(already_judged).is_flagged
    assert reload(new_report).is_flagged


def test_farmacistul_neverificat_nu_judeca(client, auth, make_user, pharmacy, medication, add_report):
    patient_report = add_report(make_user(), pharmacy, medication, "lipsa", hours_ago=1)
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=False)

    data = _confirm(client, auth, pharmacist, pharmacy, medication)

    assert data["source"] == "pacient"
    assert "review" not in data
    assert not reload(patient_report).is_flagged


def test_increderea_raportului_depinde_de_reputatie(client, auth, make_user, pharmacy, medication):
    patient = make_user(reputation="0.50")

    data = _confirm(client, auth, patient, pharmacy, medication)

    assert data["base_confidence"] == 0.30  # 0.60 x 0.50
