-- +goose Up
-- a list reads these for every work, and taking them out of payload means reading the whole file each time
alter table work_versions
    add column name text generated always as (payload ->> 'name') stored,
    add column blurb text generated always as (payload ->> 'blurb') stored,
    add column cover_media_id uuid generated always as ((payload ->> 'cover_media_id')::uuid) stored,
    add column is_nsfw boolean generated always as ((payload ->> 'is_nsfw')::boolean) stored;

create or replace view work_public.works as
select w.id, w.type,
    case when s.id is null then w.original_file_id else s.original_file_id end as original_file_id,
    w.owner_id,
    case when s.id is null or not 'name' = any(work_file_fields(w.type)) then w.name
         else s.name end as name,
    case when s.id is null or not 'blurb' = any(work_file_fields(w.type)) then w.blurb
         else s.blurb end as blurb,
    w.tags,
    case when s.id is null or not 'cover' = any(work_file_fields(w.type)) then w.cover_media_id
         else s.cover_media_id end as cover_media_id,
    case when s.id is null then w.is_nsfw else s.is_nsfw end as is_nsfw,
    w.visibility, w.created_at, w.updated_at, w.indexed_at,
    w.taken_down_at, w.taken_down_by, w.taken_down_reason,
    w.deleted_at, w.recoverable_until, w.lifecycle,
    case when s.id is null then w.work_version else s.payload ->> 'work_version' end as work_version,
    case when s.id is null then w.credited_author
         else s.payload ->> 'credited_author' end as credited_author,
    case when s.id is null then w.nickname else s.payload ->> 'nickname' end as nickname,
    case when s.id is null then w.original_format
         else s.payload ->> 'original_format' end as original_format,
    s.number as version_number,
    w.published_version_id
  from works w
  left join work_versions s on s.id = w.published_version_id;

-- the four columns are filled in after this runs, so it compares payload, which they come from
-- +goose StatementBegin
create or replace function guard_work_version() returns trigger
    language plpgsql as $$
begin
    if tg_op = 'UPDATE'
        and (to_jsonb(new) - array['summary', 'notes', 'notes_edited_at', 'withdrawn_at', 'withdrawal_explanation',
            'name', 'blurb', 'cover_media_id', 'is_nsfw'])
            = (to_jsonb(old) - array['summary', 'notes', 'notes_edited_at', 'withdrawn_at', 'withdrawal_explanation',
            'name', 'blurb', 'cover_media_id', 'is_nsfw'])
        and (
            (
                new.withdrawn_at is not distinct from old.withdrawn_at
                and new.withdrawal_explanation is not distinct from old.withdrawal_explanation
                and new.notes_edited_at is not null
            )
            or (
                new.summary is not distinct from old.summary
                and new.notes is not distinct from old.notes
                and new.notes_edited_at is not distinct from old.notes_edited_at
                and old.withdrawn_at is null
                and new.withdrawn_at is not null
            )
        ) then
        return new;
    end if;
    if tg_op = 'DELETE' and not exists (
        select 1 from works where id = old.work_id
        and (deleted_at is null or recoverable_until > now())
    ) then
        return old;
    end if;
    raise exception 'Published versions are immutable';
end;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
create or replace function guard_work_version() returns trigger
    language plpgsql as $$
begin
    if tg_op = 'UPDATE'
        and (to_jsonb(new) - array['summary', 'notes', 'notes_edited_at', 'withdrawn_at', 'withdrawal_explanation'])
            = (to_jsonb(old) - array['summary', 'notes', 'notes_edited_at', 'withdrawn_at', 'withdrawal_explanation'])
        and (
            (
                new.withdrawn_at is not distinct from old.withdrawn_at
                and new.withdrawal_explanation is not distinct from old.withdrawal_explanation
                and new.notes_edited_at is not null
            )
            or (
                new.summary is not distinct from old.summary
                and new.notes is not distinct from old.notes
                and new.notes_edited_at is not distinct from old.notes_edited_at
                and old.withdrawn_at is null
                and new.withdrawn_at is not null
            )
        ) then
        return new;
    end if;
    if tg_op = 'DELETE' and not exists (
        select 1 from works where id = old.work_id
        and (deleted_at is null or recoverable_until > now())
    ) then
        return old;
    end if;
    raise exception 'Published versions are immutable';
end;
$$;
-- +goose StatementEnd

create or replace view work_public.works as
select w.id, w.type,
    case when s.id is null then w.original_file_id else s.original_file_id end as original_file_id,
    w.owner_id,
    case when s.id is null or not 'name' = any(work_file_fields(w.type)) then w.name
         else s.payload ->> 'name' end as name,
    case when s.id is null or not 'blurb' = any(work_file_fields(w.type)) then w.blurb
         else s.payload ->> 'blurb' end as blurb,
    w.tags,
    case when s.id is null or not 'cover' = any(work_file_fields(w.type)) then w.cover_media_id
         else (s.payload ->> 'cover_media_id')::uuid end as cover_media_id,
    case when s.id is null then w.is_nsfw else (s.payload ->> 'is_nsfw')::boolean end as is_nsfw,
    w.visibility, w.created_at, w.updated_at, w.indexed_at,
    w.taken_down_at, w.taken_down_by, w.taken_down_reason,
    w.deleted_at, w.recoverable_until, w.lifecycle,
    case when s.id is null then w.work_version else s.payload ->> 'work_version' end as work_version,
    case when s.id is null then w.credited_author
         else s.payload ->> 'credited_author' end as credited_author,
    case when s.id is null then w.nickname else s.payload ->> 'nickname' end as nickname,
    case when s.id is null then w.original_format
         else s.payload ->> 'original_format' end as original_format,
    s.number as version_number,
    w.published_version_id
  from works w
  left join work_versions s on s.id = w.published_version_id;

alter table work_versions
    drop column name,
    drop column blurb,
    drop column cover_media_id,
    drop column is_nsfw;
