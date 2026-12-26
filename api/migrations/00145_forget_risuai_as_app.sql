-- +goose Up
update users set app_preference = null where app_preference = 'risu';

-- +goose Down
select 1;
