"""Scorul de incredere si clasele de actualitate (view-ul v_stock_current, T11)."""

import pytest


@pytest.mark.parametrize(
    "hours_ago, expected_class, expected_confidence",
    [
        (0.5, "confirmat", 0.60),  # 0.60 x (1 - 0.5/72)
        (5, "recent", 0.56),       # 0.60 x (1 - 5/72)
        (20, "incert", 0.43),      # 0.60 x (1 - 20/72)
    ],
)
def test_increderea_scade_liniar_in_timp(make_user, pharmacy, medication, add_report, stock_of,
                                         hours_ago, expected_class, expected_confidence):
    add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=hours_ago)

    stock = stock_of(pharmacy, medication)
    assert stock.freshness_class == expected_class
    assert float(stock.confidence) == pytest.approx(expected_confidence)


def test_raportul_mai_vechi_de_72_de_ore_nu_mai_conteaza(make_user, pharmacy, medication, add_report, stock_of):
    add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=80)

    assert stock_of(pharmacy, medication) is None  # pe harta apare "necunoscut"


@pytest.mark.parametrize(
    "in_stock, missing, expected_class",
    [
        (3, 1, "confirmat"),  # 75% "in stoc", peste pragul de 70%
        (2, 1, "incert"),     # 67%, sub prag: rapoartele se contrazic
        (1, 1, "incert"),
        (1, 3, "lipsa"),      # 75% "lipsa"
    ],
)
def test_regula_de_conflict_70_la_suta(make_user, pharmacy, medication, add_report, stock_of,
                                        in_stock, missing, expected_class):
    for _ in range(in_stock):
        add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=1)
    for _ in range(missing):
        add_report(make_user(), pharmacy, medication, "lipsa", hours_ago=1)

    stock = stock_of(pharmacy, medication)
    assert stock.freshness_class == expected_class
    assert stock.report_count == in_stock + missing


def test_confirmarea_recenta_a_farmacistului_are_prioritate(make_user, pharmacy, medication, add_report, stock_of):
    add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=0.5)
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)
    add_report(pharmacist, pharmacy, medication, "lipsa", hours_ago=1, source="farmacist", confidence="1.00")

    stock = stock_of(pharmacy, medication)
    assert stock.status == "lipsa"
    assert stock.freshness_class == "lipsa"
    assert stock.is_pharmacist_confirmed
    assert float(stock.confidence) == pytest.approx(0.99)  # 1.00 x (1 - 1/72)


def test_confirmarea_farmacistului_mai_veche_de_2_ore_nu_mai_are_prioritate(
        make_user, pharmacy, medication, add_report, stock_of):
    pharmacist = make_user(role="farmacist", pharmacy=pharmacy, verified=True)
    add_report(pharmacist, pharmacy, medication, "in_stoc", hours_ago=3, source="farmacist", confidence="1.00")
    add_report(make_user(), pharmacy, medication, "lipsa", hours_ago=0.5)

    stock = stock_of(pharmacy, medication)
    assert not stock.is_pharmacist_confirmed
    assert stock.freshness_class == "incert"  # 0.96 vs 0.60: sub 70%


def test_conteaza_doar_ultimul_raport_al_fiecarui_utilizator(make_user, pharmacy, medication, add_report, stock_of):
    user = make_user()
    add_report(user, pharmacy, medication, "lipsa", hours_ago=3)
    add_report(user, pharmacy, medication, "in_stoc", hours_ago=0.5)

    stock = stock_of(pharmacy, medication)
    assert stock.status == "in_stoc"
    assert stock.freshness_class == "confirmat"
    assert stock.report_count == 1


def test_raportul_marcat_iese_din_calcul(make_user, pharmacy, medication, add_report, stock_of):
    add_report(make_user(), pharmacy, medication, "in_stoc", hours_ago=0.5, flagged=True)

    assert stock_of(pharmacy, medication) is None
