-- +goose Up
-- a link's address counts towards the length now that a biography can hold links
alter table public_profiles drop constraint public_profiles_biography_check;
alter table public_profiles add constraint public_profiles_biography_check check (char_length(biography) <= 1000);

-- +goose Down
update public_profiles set biography = left(biography, 400) where char_length(biography) > 400;
alter table public_profiles drop constraint public_profiles_biography_check;
alter table public_profiles add constraint public_profiles_biography_check check (char_length(biography) <= 400);
