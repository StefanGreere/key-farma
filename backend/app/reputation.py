"""Reputatia si rapoartele in conflict (T18).

Cand un farmacist verificat confirma oficial stocul la farmacia lui, confirmarea
devine "adevarul" pentru rapoartele recente ale pacientilor despre aceeasi pereche
(farmacie, medicament):
- raport la fel ca farmacistul    -> reputatia autorului creste cu REWARD;
- raport contrar farmacistului    -> reputatia scade cu PENALTY, iar raportul e
  marcat (is_flagged), deci iese din calculul stocului si ajunge la moderare (T20).

Fiecare raport e judecat o singura data: fereastra incepe la confirmarea anterioara
a unui farmacist pentru aceeasi pereche (dar nu mai devreme de REVIEW_WINDOW_HOURS).
"""

from decimal import Decimal

from sqlalchemy import text

from .extensions import db

REVIEW_WINDOW_HOURS = 6  # stocul se poate schimba; rapoartele mai vechi nu sunt "gresite"
REWARD = Decimal("0.02")
PENALTY = Decimal("0.10")  # o informatie gresita costa mai mult decat castiga una corecta
MIN_REPUTATION = Decimal("0.10")  # nimeni nu ajunge la 0, reputatia se poate reface
MAX_REPUTATION = Decimal("1.00")

REVIEW_SQL = text("""
    with since as (
        select greatest(
            now() - make_interval(hours => :hours),
            coalesce(max(created_at), cast('-infinity' as timestamptz))
        ) as start_at
        from stock_reports
        where pharmacy_id = :pharmacy_id
          and medication_id = :medication_id
          and source = 'farmacist'
          and id <> :report_id
    ),
    judged as (
        select r.id, r.user_id, r.status = cast(:status as stock_status) as agrees
        from stock_reports r
        cross join since s
        where r.pharmacy_id = :pharmacy_id
          and r.medication_id = :medication_id
          and r.source = 'pacient'
          and not r.is_flagged
          and r.user_id <> :pharmacist_id
          and r.created_at >= s.start_at
    ),
    flagged as (
        update stock_reports r
        set is_flagged = true
        from judged j
        where r.id = j.id and not j.agrees
        returning r.id
    ),
    deltas as (
        select user_id,
               sum(case when agrees then cast(:reward as numeric) else -cast(:penalty as numeric) end) as delta
        from judged
        group by user_id
    ),
    updated as (
        update users u
        set reputation = least(cast(:max_rep as numeric), greatest(cast(:min_rep as numeric), u.reputation + d.delta))
        from deltas d
        where u.id = d.user_id
        returning u.id
    )
    select
        (select count(*) from judged where agrees) as agreed,
        (select count(*) from flagged) as flagged,
        (select count(*) from updated) as users_updated
""")


def review_reports(pharmacist_report):
    """Judeca rapoartele pacientilor fata de o confirmare oficiala.

    Se apeleaza in aceeasi tranzactie cu salvarea raportului farmacistului (dupa flush),
    ca totul sa se salveze sau sa se anuleze impreuna.
    """
    row = db.session.execute(REVIEW_SQL, {
        "hours": REVIEW_WINDOW_HOURS,
        "pharmacy_id": pharmacist_report.pharmacy_id,
        "medication_id": pharmacist_report.medication_id,
        "report_id": pharmacist_report.id,
        "pharmacist_id": pharmacist_report.user_id,
        "status": pharmacist_report.status,
        "reward": REWARD,
        "penalty": PENALTY,
        "min_rep": MIN_REPUTATION,
        "max_rep": MAX_REPUTATION,
    }).one()
    return {"agreed": row.agreed, "flagged": row.flagged, "users_updated": row.users_updated}
