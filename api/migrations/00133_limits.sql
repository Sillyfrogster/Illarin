-- +goose Up
alter table connection_rate_limits rename to limit_counts;
alter table limit_counts rename constraint connection_rate_limits_pkey to limit_counts_pkey;
alter index connection_rate_limits_window_start_idx rename to limit_counts_window_start_idx;

-- how often an account went over a limit without a quiet day since, and how long it waits now
create table limit_waits (
    user_id uuid not null references users (id) on delete cascade,
    action  text not null,
    hits    integer not null default 1,
    until   timestamptz not null,
    primary key (user_id, action)
);
create index limit_waits_until_idx on limit_waits (until);

-- +goose Down
drop table limit_waits;
alter table limit_counts rename to connection_rate_limits;
alter table connection_rate_limits rename constraint limit_counts_pkey to connection_rate_limits_pkey;
alter index limit_counts_window_start_idx rename to connection_rate_limits_window_start_idx;
