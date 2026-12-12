-- starea curenta a stocului pentru fiecare pereche (farmacie, medicament), calculata la citire
create or replace view v_stock_current as
with latest_per_user as (
    -- ultimul raport al fiecarui utilizator din ultimele 72 de ore, fara cele marcate
    select distinct on (r.pharmacy_id, r.medication_id, r.user_id)
        r.pharmacy_id,
        r.medication_id,
        r.status,
        r.source,
        r.base_confidence,
        r.created_at,
        extract(epoch from now() - r.created_at) / 3600.0 as age_hours
    from stock_reports r
    where not r.is_flagged
      and r.created_at > now() - interval '72 hours'
    order by r.pharmacy_id, r.medication_id, r.user_id, r.created_at desc
),
weighted as (
    -- degradare liniara: ponderea scade de la base_confidence la 0 in 72 de ore
    select *, base_confidence * (1 - age_hours / 72.0) as weight
    from latest_per_user
),
pharmacist as (
    -- cea mai noua confirmare de farmacist din ultimele 2 ore
    select distinct on (pharmacy_id, medication_id)
        pharmacy_id, medication_id, status, weight, created_at
    from weighted
    where source = 'farmacist' and age_hours < 2
    order by pharmacy_id, medication_id, created_at desc
),
totals as (
    select
        pharmacy_id,
        medication_id,
        coalesce(sum(weight) filter (where status = 'in_stoc'), 0) as score_in,
        coalesce(sum(weight) filter (where status = 'lipsa'), 0) as score_out,
        max(created_at) filter (where status = 'in_stoc') as last_in_stock_at,
        max(created_at) as last_report_at,
        count(*) as report_count
    from weighted
    group by pharmacy_id, medication_id
)
select
    t.pharmacy_id,
    t.medication_id,
    case
        when p.status is not null then p.status
        when t.score_in >= t.score_out then 'in_stoc'::stock_status
        else 'lipsa'::stock_status
    end as status,
    case
        when p.status = 'lipsa' then 'lipsa'
        when p.status = 'in_stoc' then 'confirmat'
        when greatest(t.score_in, t.score_out) < 0.70 * (t.score_in + t.score_out) then 'incert'
        when t.score_out > t.score_in then 'lipsa'
        when t.last_in_stock_at > now() - interval '2 hours' then 'confirmat'
        when t.last_in_stock_at > now() - interval '12 hours' then 'recent'
        else 'incert'
    end as freshness_class,
    round(least(1, coalesce(p.weight, greatest(t.score_in, t.score_out))), 2) as confidence,
    p.status is not null as is_pharmacist_confirmed,
    coalesce(p.created_at, t.last_report_at) as last_report_at,
    t.report_count
from totals t
left join pharmacist p using (pharmacy_id, medication_id);