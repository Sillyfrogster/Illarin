-- +goose Up

-- one row for everything that broke the same way; no emails, tokens or IP addresses
create table failures (
    id       uuid primary key default gen_random_uuid(),
    key      bytea not null unique,
    what     text not null,
    place    text not null,
    page     text not null default '',
    why      text not null,
    on_site  boolean not null default false,
    first_at timestamptz not null default now(),
    last_at  timestamptz not null default now(),
    fixed_at timestamptz
);
create index failures_last_at_idx on failures (last_at desc);

-- one row each time, under the code its visitor was shown
create table failure_codes (
    code       text not null,
    failure_id uuid not null references failures (id) on delete cascade,
    at         timestamptz not null default now()
);
create index failure_codes_failure_id_idx on failure_codes (failure_id, at desc);
create index failure_codes_at_idx on failure_codes (at);
create index failure_codes_code_idx on failure_codes (code);

-- how something staff watch last went, and how many times in a row it has failed since
create table health (
    name    text primary key constraint health_name_check check (name in ('backup', 'email')),
    good_at timestamptz,
    bad_at  timestamptz,
    fails   integer not null default 0
);
insert into health (name) values ('backup'), ('email');

-- +goose Down
drop table health;
drop table failure_codes;
drop table failures;
