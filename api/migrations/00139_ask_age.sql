-- +goose Up
alter table users add column adult_since timestamptz;
alter table oauth_states add column adult boolean not null default false;

-- +goose Down
alter table oauth_states drop column adult;
alter table users drop column adult_since;
