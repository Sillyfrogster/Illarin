-- +goose Up
alter table public_profiles
    add column status text not null default '' check (char_length(status) <= 80);
alter table profile_recommendations
    add column review text not null default '' check (char_length(review) <= 280);

-- +goose Down
alter table profile_recommendations drop column review;
alter table public_profiles drop column status;
