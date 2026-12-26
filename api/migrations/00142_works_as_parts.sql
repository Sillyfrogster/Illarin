-- +goose Up
-- a draft is a version with no number, so a draft and a published version hold the same things
drop trigger work_versions_immutable on work_versions;
drop trigger work_version_media_immutable on work_version_media;
drop trigger recorded_work_media_immutable on work_media;
drop trigger capture_work_version_summary on work_versions;
drop trigger record_publish on work_versions;
drop trigger invalidate_private_prompts_candidate on private_prompts;
drop trigger private_prompts_need_an_allowed_app_after_app_change on private_prompt_apps;
drop trigger private_prompts_need_an_allowed_app_after_prompt_change on private_prompts;
drop view inbox_entries;
drop schema work_public cascade;
drop function record_initial_work_version(uuid, boolean);
drop function record_work_version(uuid, boolean, text, text, text);
drop function update_published_page(uuid);
drop function work_payload(works, uuid[]);
drop function work_pictures(uuid);
drop function work_private_prompts(uuid);
drop function capture_work_version_summary();
drop function guard_work_version_media();

alter table works alter column name set default '';
alter table work_versions
    alter column number drop not null,
    alter column payload drop not null,
    alter column private_prompts drop not null,
    alter column name drop expression,
    alter column blurb drop expression,
    alter column cover_media_id drop expression,
    alter column is_nsfw drop expression,
    alter column tags drop expression,
    alter column look drop expression;
drop function text_list(jsonb);
alter table work_versions
    alter column name set default '',
    alter column name set not null,
    alter column blurb set default '',
    alter column blurb set not null,
    alter column tags set default '{}',
    alter column tags set not null,
    alter column look set default '{}',
    alter column look set not null,
    add column creator_notes   text  not null default '',
    add column work_version    text  not null default '',
    add column credited_author text  not null default '',
    add column nickname        text  not null default '',
    add column original_format text,
    add column formats         jsonb not null default '[]'
        constraint work_versions_formats_check check (jsonb_typeof(formats) = 'array'),
    add column formats_stamp   text  not null default '';
create unique index work_versions_one_draft_idx on work_versions (work_id) where number is null;
create index work_versions_formats_stamp_idx on work_versions (formats_stamp);

-- what a work's file holds, one row for each role
create table work_parts (
    version_id uuid    not null references work_versions (id) on delete cascade,
    role       text    not null,
    id         uuid    not null,
    type       text    not null,
    shape      integer not null,
    hidden     boolean not null default false,
    options    jsonb   not null default '{}',
    content    jsonb   not null,
    files      uuid[]  not null default '{}',
    primary key (version_id, role)
);
create index work_parts_files_idx on work_parts using gin (files);

-- the text of private prompts, kept apart so that reading a part can never return it
create table work_private_prompts (
    version_id uuid not null references work_versions (id) on delete cascade,
    prompt_id  uuid not null,
    text       text not null,
    source_key text constraint work_private_prompts_source_key_check
        check (source_key = btrim(source_key) and char_length(source_key) between 1 and 256),
    primary key (version_id, prompt_id)
);

-- what a file held that Illarin can't read, handed back on download
create table work_kept_data (
    version_id uuid not null references work_versions (id) on delete cascade,
    owner_type text not null constraint work_kept_data_owner_type_check check (owner_type in ('asset', 'element', 'item')),
    owner_id   uuid not null,
    namespace  text not null,
    payload    json not null,
    primary key (version_id, owner_type, owner_id, namespace)
);

-- fonts and pictures from inside a theme
create table work_files (
    id         uuid primary key,
    work_id    uuid not null references works (id) on delete cascade,
    blob_id    uuid references blobs (id),
    media_type text not null,
    byte_size  bigint not null,
    created_at timestamptz not null default now()
);
create index work_files_work_idx on work_files (work_id);
create index work_files_blob_idx on work_files (blob_id);

create function draft_of(work uuid) returns uuid language sql stable as
$$ select id from work_versions where work_id = work and number is null $$;

create view drafted_works as
select w.id, w.type, w.owner_id, v.id as version_id, v.name, v.blurb, v.tags, v.cover_media_id,
       v.is_nsfw, v.creator_notes, v.look, v.work_version, v.credited_author, v.nickname,
       v.original_format, v.original_file_id, v.formats, w.visibility, w.lifecycle,
       w.published_version_id, w.adult_by_staff, w.created_at, w.updated_at,
       w.taken_down_at, w.taken_down_by, w.taken_down_reason, w.takedown_asked_at, w.takedown_final,
       w.deleted_at, w.recoverable_until
  from works w
  join work_versions v on v.work_id = w.id and v.number is null;

-- a work as readers have it, or its draft until it is published; only the owner and staff may read this one
create view shown_works as
select w.id, w.type, w.owner_id, v.id as version_id, v.name, v.blurb, v.tags, v.cover_media_id,
       (v.is_nsfw or w.adult_by_staff) as is_nsfw, v.creator_notes, v.look, v.work_version, v.credited_author, v.nickname,
       v.original_format, v.original_file_id, v.formats, w.visibility, w.lifecycle,
       w.published_version_id, w.adult_by_staff, w.created_at, w.updated_at,
       w.taken_down_at, w.taken_down_by, w.taken_down_reason, w.takedown_asked_at, w.takedown_final,
       w.deleted_at, w.recoverable_until, v.number as version_number
  from works w
  join work_versions v
    on v.work_id = w.id
   and case when w.published_version_id is null then v.number is null else v.id = w.published_version_id end;

-- the works anyone with the link can open
create view linked_works as
select * from shown_works
 where lifecycle = 'published' and published_version_id is not null
   and deleted_at is null and taken_down_at is null;

-- the works anyone can find in Browse, on a profile and in a feed
create view listed_works as
select * from linked_works where visibility = 'listed';

create function shown_of(work uuid) returns uuid language sql stable as
$$ select version_id from shown_works where id = work $$;

create view inbox_entries as
select entry.*
  from notifications entry
 where (entry.work_id is null or exists (
            select 1 from works subject
             where subject.id = entry.work_id and subject.owner_id = entry.account_id)
        or exists (select 1 from linked_works subject where subject.id = entry.work_id))
   and (entry.type <> 'work_recommended' or exists (
        select 1 from profile_recommendations recommendation
          join users person on person.id = recommendation.user_id
         where recommendation.user_id = entry.by_id and recommendation.work_id = entry.work_id
           and person.closing_since is null
           and not exists (select 1 from restricted_profiles where user_id = person.id)))
   and (entry.type <> 'post_published' or exists (
        select 1 from posts post
         where post.id = entry.post_id and post.status = 'published' and post.deleted_at is null));

-- +goose StatementBegin
create function version_pictures(version uuid) returns uuid[] language sql stable as $$
    select coalesce(array_agg(distinct media_id), '{}'::uuid[]) from (
        select media_id from work_version_media where version_id = version
        union select cover_media_id from work_versions where id = version and cover_media_id is not null
        union select (value #>> '{}')::uuid from work_parts,
            lateral jsonb_path_query(content, '$.images[*].mediaId') value
            where version_id = version and type = 'image_set'
    ) referenced
$$;

-- makes one version hold exactly what another version of the same work holds
create function copy_work_version(source uuid, target uuid) returns void language plpgsql as $$
begin
    update work_versions into_version
       set (name, blurb, tags, cover_media_id, is_nsfw, creator_notes, look, work_version,
            credited_author, nickname, original_format, original_file_id, formats, formats_stamp)
         = (from_version.name, from_version.blurb, from_version.tags, from_version.cover_media_id,
            from_version.is_nsfw, from_version.creator_notes, from_version.look, from_version.work_version,
            from_version.credited_author, from_version.nickname, from_version.original_format,
            from_version.original_file_id, from_version.formats, from_version.formats_stamp)
      from work_versions from_version
     where into_version.id = target and from_version.id = source;

    delete from work_parts where version_id = target;
    insert into work_parts (version_id, role, id, type, shape, hidden, options, content, files)
    select target, role, id, type, shape, hidden, options, content, files from work_parts where version_id = source;

    delete from work_private_prompts where version_id = target;
    insert into work_private_prompts (version_id, prompt_id, text, source_key)
    select target, prompt_id, text, source_key from work_private_prompts where version_id = source;

    delete from work_kept_data where version_id = target;
    insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
    select target, owner_type, owner_id, namespace, payload from work_kept_data where version_id = source;

    delete from work_version_media where version_id = target and media_id <> all(version_pictures(source));
    insert into work_version_media (version_id, work_id, media_id)
    select target, kept.work_id, media_id
      from work_versions kept, unnest(version_pictures(source)) media_id
     where kept.id = target
    on conflict do nothing;
end;
$$;

-- gives the draft the next number, shows it to readers and starts a new draft from it
create function publish_draft(target uuid, given_summary text, given_notes text, given_label text)
returns uuid language plpgsql as $$
declare
    owned works%rowtype;
    drafted uuid;
    started uuid;
begin
    select * into owned from works where id = target for update;
    if not found or owned.lifecycle <> 'published'
        or (owned.deleted_at is not null and owned.recoverable_until <= now()) then
        return null;
    end if;
    drafted := draft_of(target);
    perform 1 from work_media where id = any(version_pictures(drafted)) for share;
    insert into work_version_media (version_id, work_id, media_id)
    select drafted, target, unnest(version_pictures(drafted)) on conflict do nothing;

    update work_versions
       set number = (select coalesce(max(number), 0) + 1 from work_versions where work_id = target),
           recorded_at = now(), version_label = coalesce(given_label, work_version),
           summary = coalesce(given_summary, ''), notes = coalesce(given_notes, '')
     where id = drafted;
    update works set published_version_id = drafted where id = target;

    insert into work_versions (work_id) values (target) returning id into started;
    perform copy_work_version(drafted, started);
    return drafted;
end;
$$;

-- shows readers the draft's page under the version they already have
create function update_published_page(target uuid) returns uuid language plpgsql as $$
declare
    published uuid;
    drafted uuid;
begin
    select published_version_id into published from works where id = target for update;
    if published is null then
        return null;
    end if;
    drafted := draft_of(target);
    perform 1 from work_media where id = any(version_pictures(drafted)) for share;
    perform set_config('illarin.updating_page', 'on', true);
    perform copy_work_version(drafted, published);
    perform set_config('illarin.updating_page', 'off', true);
    update works set updated_at = now() where id = target;
    return published;
end;
$$;

create or replace function guard_work_version() returns trigger language plpgsql as $$
declare
    page constant text[] := array['name', 'blurb', 'cover_media_id', 'is_nsfw', 'tags', 'look', 'creator_notes',
        'work_version', 'credited_author', 'nickname', 'original_format', 'original_file_id'];
    measured constant text[] := array['formats', 'formats_stamp'];
    noted constant text[] := array['summary', 'notes', 'notes_edited_at', 'withdrawn_at', 'withdrawal_explanation'];
begin
    if old.number is null then
        return coalesce(new, old);
    end if;
    if tg_op = 'UPDATE' and current_setting('illarin.updating_page', true) = 'on'
        and (to_jsonb(new) - page - measured) = (to_jsonb(old) - page - measured) then
        return new;
    end if;
    if tg_op = 'UPDATE' and (to_jsonb(new) - measured) = (to_jsonb(old) - measured) then
        return new;
    end if;
    if tg_op = 'UPDATE'
        and (to_jsonb(new) - noted) = (to_jsonb(old) - noted)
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

create function guard_version_rows() returns trigger language plpgsql as $$
begin
    if coalesce(current_setting('illarin.updating_page', true), '') <> 'on' and exists (
        select 1 from work_versions
         where number is not null
           and id in (case when tg_op <> 'INSERT' then old.version_id end, case when tg_op <> 'DELETE' then new.version_id end)
    ) then
        raise exception 'Published versions are immutable';
    end if;
    return coalesce(new, old);
end;
$$;

create or replace function guard_recorded_work_media() returns trigger language plpgsql as $$
begin
    if not exists (select 1 from work_version_media kept join work_versions version on version.id = kept.version_id
                    where kept.media_id = old.id and version.number is not null) then
        return new;
    end if;
    if new.blob_id is null
        and (to_jsonb(new) - 'blob_id') = (to_jsonb(old) - 'blob_id')
        and (exists (select 1 from blobs b join blob_tombstones t on t.sha256 = b.sha256
                     where b.id = old.blob_id)
             or not exists (select 1 from works where id = old.work_id
                            and (deleted_at is null or recoverable_until > now()))) then
        return new;
    end if;
    raise exception 'Published media is immutable';
end;
$$;

create or replace function private_prompts_need_an_allowed_app() returns trigger language plpgsql as $$
declare
    changed jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    checked uuid := coalesce((changed ->> 'work_id')::uuid,
        (select work_id from work_versions where id = (changed ->> 'version_id')::uuid));
    has_prompts boolean := exists (select 1 from work_private_prompts where version_id = draft_of(checked));
    has_apps boolean := exists (select 1 from private_prompt_apps where work_id = checked);
begin
    if draft_of(checked) is null or has_prompts = has_apps then
        return null;
    end if;
    if has_prompts then
        raise exception 'private prompts need an allowed app';
    end if;
    raise exception 'allowed apps need private prompts';
end;
$$;
-- +goose StatementEnd

create trigger work_versions_immutable before update or delete on work_versions
    for each row execute function guard_work_version();
create trigger work_parts_immutable before insert or update or delete on work_parts
    for each row execute function guard_version_rows();
create trigger work_private_prompts_immutable before insert or update or delete on work_private_prompts
    for each row execute function guard_version_rows();
create trigger work_kept_data_immutable before insert or update or delete on work_kept_data
    for each row execute function guard_version_rows();
create trigger work_version_media_immutable before insert or update or delete on work_version_media
    for each row execute function guard_version_rows();
create trigger recorded_work_media_immutable before update on work_media
    for each row execute function guard_recorded_work_media();
create trigger record_publish after update of number on work_versions
    for each row when (old.number is null and new.number is not null)
    execute function record_event('publish', 'work_id');
create constraint trigger private_prompts_need_an_allowed_app_after_app_change
    after insert or update or delete on private_prompt_apps deferrable initially deferred
    for each row execute function private_prompts_need_an_allowed_app();
create constraint trigger private_prompts_need_an_allowed_app_after_prompt_change
    after insert or update or delete on work_private_prompts deferrable initially deferred
    for each row execute function private_prompts_need_an_allowed_app();

-- +goose Down
-- +goose StatementBegin
do $$
begin
    raise exception 'works saved in the new tables have no copy in the old ones; restore a backup to go back';
end;
$$;
-- +goose StatementEnd
