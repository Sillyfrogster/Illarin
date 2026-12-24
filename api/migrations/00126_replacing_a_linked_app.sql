-- +goose Up
alter table connection_requests
    add column replaces_app_id uuid references connected_apps (id) on delete set null;
alter table connection_authorizations
    add column replaces_app_id uuid references connected_apps (id) on delete set null,
    drop column user_code_hash;

-- +goose Down
delete from connection_authorizations;
alter table connection_authorizations
    add column user_code_hash bytea not null
        constraint connection_authorizations_user_code_hash_check check (octet_length(user_code_hash) = 32),
    drop column replaces_app_id;
alter table connection_requests drop column replaces_app_id;
