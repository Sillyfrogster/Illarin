-- +goose Up
alter table public_profiles add column look jsonb not null default '{}';

-- +goose Down
alter table public_profiles drop column look;
