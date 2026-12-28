-- +goose Up
create table discord_roles (
    discord_id text primary key,
    held       boolean not null,
    tried_at   timestamptz not null
);

-- +goose Down
drop table discord_roles;
