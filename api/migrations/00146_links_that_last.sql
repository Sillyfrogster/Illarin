-- +goose Up
create table app_token_pairs (
    id bigint generated always as identity primary key,
    connected_app_id uuid not null references connected_apps (id) on delete cascade,
    access_token_hash bytea unique
        constraint app_token_pairs_access_token_hash_check check (octet_length(access_token_hash) = 32),
    refresh_token_hash bytea not null unique
        constraint app_token_pairs_refresh_token_hash_check check (octet_length(refresh_token_hash) = 32),
    retired_at timestamptz
);
create index app_token_pairs_connected_app_id_idx on app_token_pairs (connected_app_id);
create index app_token_pairs_retired_at_idx on app_token_pairs (retired_at);

insert into app_token_pairs (connected_app_id, refresh_token_hash, retired_at)
select history.connected_app_id, history.token_hash, history.rotated_at
  from app_refresh_history as history
  join connected_apps as app on app.id = history.connected_app_id and app.revoked_at is null
 where history.detectable_until > now()
 order by history.rotated_at;

insert into app_token_pairs (connected_app_id, access_token_hash, refresh_token_hash)
select app.id,
       (select token.token_hash
          from app_access_tokens as token
         where token.connected_app_id = app.id and token.expires_at > now()
         order by token.created_at desc
         limit 1),
       app.refresh_token_hash
  from connected_apps as app
 where app.revoked_at is null;

drop table app_access_tokens;
drop table app_refresh_history;
alter table connected_apps
    drop constraint connected_apps_credential_state_check,
    drop column refresh_token_hash;

-- +goose Down
create table app_access_tokens (
    token_hash bytea primary key
        constraint app_access_tokens_hash_check check (octet_length(token_hash) = 32),
    connected_app_id uuid not null references connected_apps (id) on delete cascade,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    constraint app_access_tokens_expiry_check check (expires_at > created_at)
);
create index app_access_tokens_connected_app_id_idx on app_access_tokens (connected_app_id);
create index app_access_tokens_expires_at_idx on app_access_tokens (expires_at);

create table app_refresh_history (
    token_hash bytea primary key
        constraint app_refresh_history_hash_check check (octet_length(token_hash) = 32),
    connected_app_id uuid not null references connected_apps (id) on delete cascade,
    rotated_at timestamptz not null default now(),
    detectable_until timestamptz not null,
    constraint app_refresh_history_detection_check check (detectable_until > rotated_at)
);
create index app_refresh_history_connected_app_id_idx on app_refresh_history (connected_app_id);
create index app_refresh_history_detectable_until_idx on app_refresh_history (detectable_until);

insert into app_refresh_history (token_hash, connected_app_id, rotated_at, detectable_until)
select refresh_token_hash, connected_app_id, retired_at, retired_at + interval '90 days'
  from app_token_pairs
 where retired_at is not null;

insert into app_access_tokens (token_hash, connected_app_id, expires_at)
select access_token_hash, connected_app_id, now() + interval '30 days'
  from app_token_pairs
 where retired_at is null and access_token_hash is not null;

alter table connected_apps
    add column refresh_token_hash bytea
        constraint connected_apps_refresh_token_hash_key unique;
update connected_apps as app
   set refresh_token_hash = (
       select pair.refresh_token_hash
         from app_token_pairs as pair
        where pair.connected_app_id = app.id and pair.retired_at is null
        order by pair.id desc
        limit 1)
 where app.revoked_at is null;
alter table connected_apps add constraint connected_apps_credential_state_check
    check ((revoked_at is not null and refresh_token_hash is null)
        or (revoked_at is null and refresh_token_hash is not null and octet_length(refresh_token_hash) = 32));

drop table app_token_pairs;
