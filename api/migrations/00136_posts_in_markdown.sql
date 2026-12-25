-- +goose Up
-- +goose StatementBegin
do $$
begin
    if exists (select 1 from posts where jsonb_array_length(body -> 'content') > 0)
        or exists (select 1 from post_revisions where jsonb_array_length(body -> 'content') > 0) then
        raise exception 'there are posts written in the old format, which this would erase';
    end if;
end
$$;
-- +goose StatementEnd
alter table posts drop column body_version;
alter table posts alter column body type text using '';
alter table post_revisions drop column body_version;
alter table post_revisions alter column body type text using '';

-- +goose Down
-- +goose StatementBegin
do $$
begin
    if exists (select 1 from posts where body <> '') or exists (select 1 from post_revisions where body <> '') then
        raise exception 'there are posts written in Markdown, which this would erase';
    end if;
end
$$;
-- +goose StatementEnd
alter table posts alter column body type jsonb using '{"version":2,"content":[]}'::jsonb;
alter table posts add column body_version integer not null default 2;
alter table posts alter column body_version drop default;
alter table post_revisions alter column body type jsonb using '{"version":2,"content":[]}'::jsonb;
alter table post_revisions add column body_version integer not null default 2;
alter table post_revisions alter column body_version drop default;
