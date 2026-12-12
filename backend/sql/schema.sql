begin;

-- tipuri enumerate
create type user_role     as enum ('pacient', 'farmacist', 'admin');
create type stock_status  as enum ('in_stoc', 'lipsa');
create type report_source as enum ('farmacist', 'pacient');

-- farmaciile din Bucuresti
create table pharmacies (
    id            serial primary key,
    osm_id        bigint unique,
    name          varchar(120) not null,
    chain         varchar(60),
    address       varchar(200),
    opening_hours varchar(120),
    is_nonstop    boolean not null default false,
    lat           double precision not null,
    lon           double precision not null,
    arcgis_oid    integer unique
);

-- catalogul de medicamente
create table medications (
    id          serial primary key,
    name        varchar(120) not null,
    dci         varchar(120) not null,
    form        varchar(40),
    strength    varchar(40),
    rx_required boolean not null default false
);

-- un medicament apare o singura data pentru aceeasi forma si concentratie
create unique index uq_medications_name_form_strength
    on medications (lower(name), coalesce(form, ''), coalesce(strength, ''));

-- conturile (pacient, farmacist, admin)
create table users (
    id            uuid primary key default gen_random_uuid(),
    email         varchar(120) not null unique,
    password_hash varchar(72) not null,
    full_name     varchar(80),
    role          user_role not null default 'pacient',
    pharmacy_id   integer references pharmacies(id) on delete set null,
    is_verified   boolean not null default false,
    reputation    numeric(3,2) not null default 1.00 check (reputation between 0 and 1),
    created_at    timestamptz not null default now()
);

-- rapoartele de stoc
create table stock_reports (
    id              bigserial primary key,
    pharmacy_id     integer not null references pharmacies(id),
    medication_id   integer not null references medications(id),
    user_id         uuid not null references users(id),
    status          stock_status not null,
    source          report_source not null,
    base_confidence numeric(3,2) not null check (base_confidence between 0 and 1),
    created_at      timestamptz not null default now(),
    is_flagged      boolean not null default false
);

-- index pentru ultimele rapoarte pentru un medicament, pe farmacie
create index idx_stock_reports_lookup
    on stock_reports (medication_id, pharmacy_id, created_at desc);

-- ultima clasa de actualitate trimisa clientilor, pentru fiecare pereche (T19)
-- jobul de degradare o compara cu v_stock_current ca sa emita doar schimbarile
create table freshness_snapshot (
    pharmacy_id     integer not null references pharmacies(id) on delete cascade,
    medication_id   integer not null references medications(id) on delete cascade,
    freshness_class varchar(20) not null,
    updated_at      timestamptz not null default now(),
    primary key (pharmacy_id, medication_id)
);

commit;