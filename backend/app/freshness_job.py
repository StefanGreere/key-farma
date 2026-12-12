"""Jobul de degradare al actualitatii (T19).

Clasa de actualitate (confirmat / recent / incert / ...) se schimba si fara rapoarte
noi, doar pentru ca trece timpul. La fiecare FRESHNESS_JOB_MINUTES, jobul compara
v_stock_current cu freshness_snapshot (ultima clasa cunoscuta de clienti) si trimite
freshness_changed prin Socket.IO doar pentru perechile care s-au schimbat.

La un raport nou, remember_current_state() actualizeaza snapshot-ul in aceeasi
tranzactie, deci schimbarea e anuntata o singura data (prin stock_update, T17).
"""

import atexit
import os
from collections import defaultdict
from datetime import datetime, timezone

import click
from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import text

from .extensions import db
from .realtime import emit_freshness_changed
from .stock import current_stock

JOB_LOCK_KEY = 1900190019  # un singur job ruleaza odata, chiar daca exista mai multe procese

TRY_LOCK_SQL = text("select pg_try_advisory_xact_lock(:key)")

CHANGES_SQL = text("""
    with current_state as (
        select pharmacy_id, medication_id, freshness_class from v_stock_current
    ),
    changes as (
        select pharmacy_id,
               medication_id,
               s.freshness_class as old_class,
               coalesce(c.freshness_class, 'necunoscut') as new_class
        from current_state c
        full join freshness_snapshot s using (pharmacy_id, medication_id)
        where c.freshness_class is distinct from s.freshness_class
    ),
    upserted as (
        insert into freshness_snapshot (pharmacy_id, medication_id, freshness_class, updated_at)
        select c.pharmacy_id, c.medication_id, c.freshness_class, now()
        from current_state c
        join changes ch using (pharmacy_id, medication_id)
        on conflict (pharmacy_id, medication_id)
        do update set freshness_class = excluded.freshness_class, updated_at = excluded.updated_at
        returning 1
    ),
    removed as (
        -- perechile fara rapoarte in ultimele 72 h au devenit "necunoscut"
        delete from freshness_snapshot s
        where not exists (
            select 1 from current_state c
            where c.pharmacy_id = s.pharmacy_id and c.medication_id = s.medication_id
        )
        returning 1
    )
    select pharmacy_id, medication_id, old_class, new_class
    from changes
    order by medication_id, pharmacy_id
""")

REMEMBER_SQL = text("""
    insert into freshness_snapshot (pharmacy_id, medication_id, freshness_class, updated_at)
    select pharmacy_id, medication_id, freshness_class, now()
    from v_stock_current
    where pharmacy_id = :pharmacy_id and medication_id = :medication_id
    on conflict (pharmacy_id, medication_id)
    do update set freshness_class = excluded.freshness_class, updated_at = excluded.updated_at
""")


def remember_current_state(pharmacy_id, medication_id):
    """Apelata la un raport nou, inainte de commit: clientii afla schimbarea prin stock_update."""
    db.session.execute(REMEMBER_SQL, {"pharmacy_id": pharmacy_id, "medication_id": medication_id})


def run_freshness_job():
    """Ruleaza o data. Intoarce lista schimbarilor, sau None daca alt proces ruleaza deja jobul."""
    if not db.session.scalar(TRY_LOCK_SQL, {"key": JOB_LOCK_KEY}):
        db.session.rollback()
        return None
    rows = db.session.execute(CHANGES_SQL).all()
    db.session.commit()

    by_medication = defaultdict(list)
    for row in rows:
        by_medication[row.medication_id].append({
            "pharmacy_id": row.pharmacy_id,
            "old_class": row.old_class,
            **current_stock(row.pharmacy_id, row.medication_id),
        })
    for medication_id, changes in by_medication.items():
        emit_freshness_changed(medication_id, changes)

    return [dict(row._mapping) for row in rows]


def _job(app):
    with app.app_context():
        try:
            changes = run_freshness_job()
        except Exception:
            db.session.rollback()
            app.logger.exception("Jobul de actualitate a esuat")
            return
        if changes is None:
            app.logger.info("Jobul de actualitate ruleaza deja in alt proces")
        else:
            app.logger.info("Jobul de actualitate: %d perechi schimbate", len(changes))


def _should_start(app):
    if not app.config["SCHEDULER_ENABLED"]:
        return False
    # in modul debug, Flask porneste doua procese; jobul ruleaza doar in cel care serveste cererile
    if app.debug and os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        return False
    return True


def init_freshness_job(app):
    @app.cli.command("freshness-job")
    def freshness_job_command():
        """Ruleaza o data jobul de actualitate si afiseaza schimbarile."""
        changes = run_freshness_job()
        if changes is None:
            click.echo("Jobul ruleaza deja in alt proces.")
            return
        click.echo(f"Perechi schimbate: {len(changes)}")
        for change in changes:
            click.echo(
                f"  farmacia {change['pharmacy_id']}, medicamentul {change['medication_id']}: "
                f"{change['old_class']} -> {change['new_class']}"
            )

    if not _should_start(app):
        return

    scheduler = BackgroundScheduler(daemon=True, timezone="UTC")
    scheduler.add_job(
        _job,
        "interval",
        minutes=app.config["FRESHNESS_JOB_MINUTES"],
        args=[app],
        id="freshness_job",
        next_run_time=datetime.now(timezone.utc),  # prima rulare imediat la pornire
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    atexit.register(lambda: scheduler.shutdown(wait=False))
    app.logger.info("Jobul de actualitate pornit (la %d min)", app.config["FRESHNESS_JOB_MINUTES"])
