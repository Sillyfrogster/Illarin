-- +goose Up
alter table oauth_states drop column nsfw_preference;
alter table oauth_states drop column app_preference;

-- +goose Down
alter table oauth_states add column app_preference text;
alter table oauth_states add column nsfw_preference text
    constraint oauth_states_nsfw_preference_check
    check (nsfw_preference in ('hidden', 'blurred', 'shown'));
