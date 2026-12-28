-- +goose Up
alter table extension_release_imports
    add column tries integer not null default 0,
    add column tried_at timestamptz;

-- +goose Down
alter table extension_release_imports
    drop column tried_at,
    drop column tries;
