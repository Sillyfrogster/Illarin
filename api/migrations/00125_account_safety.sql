-- +goose Up
alter table users
    add column two_step_secret bytea,
    add column two_step_since timestamptz,
    add column two_step_last_step bigint not null default 0,
    add column closing_since timestamptz;

create index users_closing_since_idx on users (closing_since) where closing_since is not null;

alter table sessions
    add column id uuid not null default gen_random_uuid() unique,
    add column device text not null default '',
    add column created_at timestamptz not null default now(),
    add column last_used_at timestamptz not null default now();

create table backup_codes (
    user_id   uuid not null references users (id) on delete cascade,
    code_hash bytea not null,
    primary key (user_id, code_hash)
);

create table second_steps (
    token_hash bytea primary key,
    user_id    uuid not null references users (id) on delete cascade,
    expires_at timestamptz not null,
    constraint second_step_token_hash_check check (octet_length(token_hash) = 32)
);

create table sign_in_failures (
    key_hash  bytea primary key,
    failures  integer not null,
    failed_at timestamptz not null
);

-- +goose Down
drop table sign_in_failures;
drop table second_steps;
drop table backup_codes;
alter table sessions
    drop column id,
    drop column device,
    drop column created_at,
    drop column last_used_at;
alter table users
    drop column two_step_secret,
    drop column two_step_since,
    drop column two_step_last_step,
    drop column closing_since;
