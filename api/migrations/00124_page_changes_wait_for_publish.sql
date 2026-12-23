-- +goose Up
alter table works add column look jsonb not null default '{}'::jsonb;

-- what the work holds now, in the shape a version keeps
-- +goose StatementBegin
create function work_pictures(target uuid) returns uuid[] language sql stable as $$
    select coalesce(array_agg(distinct media_id), '{}'::uuid[]) from (
        select id as media_id from work_media where work_id = target and is_current
        union select cover_media_id from works where id = target and cover_media_id is not null
        union select (value #>> '{}')::uuid from work_blocks,
            lateral jsonb_path_query(elements, '$[*] ? (@.type == "image_set").content.images[*].mediaId') value
            where work_id = target
    ) referenced
$$;

create function work_payload(owned works, pictures uuid[]) returns jsonb language sql stable as $$
    select jsonb_build_object(
        'schema_version', 1,
        'type', owned.type, 'name', owned.name, 'blurb', owned.blurb,
        'tags', owned.tags, 'is_nsfw', owned.is_nsfw, 'look', owned.look,
        'work_version', owned.work_version, 'credited_author', owned.credited_author,
        'nickname', owned.nickname, 'original_format', owned.original_format,
        'cover_media_id', owned.cover_media_id,
        'media_ids', pictures,
        'blocks', coalesce((select jsonb_agg(to_jsonb(b) - 'work_id' order by b.position)
            from work_blocks b where b.work_id = owned.id), '[]'::jsonb),
        'preserved_data', coalesce((select jsonb_agg(jsonb_build_object(
            'id', p.id, 'owner_type', p.owner_type, 'owner_id', p.owner_id,
            'namespace', p.namespace, 'payload', p.payload::text) order by p.id)
            from work_preserved_data p where p.work_id = owned.id), '[]'::jsonb))
$$;

create function work_private_prompts(target uuid) returns jsonb language sql stable as $$
    select coalesce(jsonb_agg(to_jsonb(p) - 'work_id' order by p.owner_type, p.owner_id), '[]'::jsonb)
      from private_prompts p where p.work_id = target
$$;

create or replace function record_work_version(
    target uuid, baseline boolean, given_summary text, given_notes text, given_label text
) returns uuid language plpgsql as $$
declare
    owned works%rowtype;
    recorded uuid;
    pictures uuid[];
begin
    select * into owned from works where id = target for update;
    if not found or owned.lifecycle <> 'published'
        or (owned.deleted_at is not null and owned.recoverable_until <= now()) then
        return null;
    end if;

    pictures := work_pictures(target);
    perform 1 from work_media where id = any(pictures) for share;

    insert into work_versions
        (work_id, number, initial_recorded, version_label,
         original_file_id, payload, private_prompts, summary, notes)
    values (target,
        (select coalesce(max(number), 0) + 1 from work_versions where work_id = target),
        baseline, coalesce(given_label, owned.work_version),
        owned.original_file_id, work_payload(owned, pictures),
        work_private_prompts(target),
        coalesce(given_summary, ''), coalesce(given_notes, ''))
    returning id into recorded;

    insert into work_version_media (version_id, work_id, media_id)
    select recorded, target, unnest(pictures);

    update works set published_version_id = recorded where id = target;
    return recorded;
end;
$$;

-- shows readers the page as it is now under the version they already have
create function update_published_page(target uuid) returns uuid language plpgsql as $$
declare
    owned works%rowtype;
    pictures uuid[];
begin
    select * into owned from works where id = target for update;
    if not found or owned.published_version_id is null then
        return null;
    end if;

    pictures := work_pictures(target);
    perform 1 from work_media where id = any(pictures) for share;

    perform set_config('illarin.updating_page', 'on', true);
    update work_versions
       set payload = work_payload(owned, pictures), private_prompts = work_private_prompts(target)
     where id = owned.published_version_id;
    delete from work_version_media
     where version_id = owned.published_version_id and media_id <> all(pictures);
    insert into work_version_media (version_id, work_id, media_id)
    select owned.published_version_id, target, unnest(pictures)
    on conflict do nothing;
    perform set_config('illarin.updating_page', 'off', true);

    update works set updated_at = now() where id = target;
    return owned.published_version_id;
end;
$$;

create or replace function guard_work_version_media() returns trigger language plpgsql as $$
begin
    if tg_op = 'INSERT' then
        if exists (select 1 from work_versions where id = new.version_id
            and payload->'media_ids' @> to_jsonb(array[new.media_id])) then
            return new;
        end if;
    elsif tg_op = 'DELETE' and (current_setting('illarin.updating_page', true) = 'on'
        or not exists (select 1 from work_versions where id = old.version_id)) then
        return old;
    end if;
    raise exception 'Published media references are immutable';
end;
$$;
-- +goose StatementEnd

-- page edits went live as they were saved until now, so each published version takes on what readers already see
alter table work_versions disable trigger work_versions_immutable;
update work_versions s
   set payload = s.payload || jsonb_build_object(
        'tags', shown.tags, 'look', w.look, 'name', shown.name, 'blurb', shown.blurb,
        'cover_media_id', shown.cover_media_id,
        'media_ids', (select coalesce(jsonb_agg(m.id), '[]'::jsonb)
                        from work_public.work_media m where m.work_id = w.id),
        'blocks', coalesce((select jsonb_agg(to_jsonb(b) - 'work_id' order by b.position)
                        from work_public.work_blocks b where b.work_id = w.id), '[]'::jsonb))
  from works w
  join work_public.works shown on shown.id = w.id
 where s.id = w.published_version_id;
alter table work_versions enable trigger work_versions_immutable;

insert into work_version_media (version_id, work_id, media_id)
select w.published_version_id, w.id, m.id
  from works w
  join work_public.work_media m on m.work_id = w.id
 where w.published_version_id is not null
    on conflict do nothing;

create function text_list(list jsonb) returns text[] language sql immutable as $$
    select array(select jsonb_array_elements_text(coalesce(list, '[]'::jsonb)))
$$;

alter table work_versions
    add column tags text[] generated always as (text_list(payload -> 'tags')) stored,
    add column look jsonb generated always as (coalesce(payload -> 'look', '{}'::jsonb)) stored;

-- +goose StatementBegin
create or replace function guard_work_version() returns trigger
    language plpgsql as $$
declare
    derived constant text[] := array['name', 'blurb', 'cover_media_id', 'is_nsfw', 'tags', 'look'];
    noted constant text[] := array['summary', 'notes', 'notes_edited_at', 'withdrawn_at', 'withdrawal_explanation'];
begin
    if tg_op = 'UPDATE' and current_setting('illarin.updating_page', true) = 'on'
        and (to_jsonb(new) - derived - array['payload', 'private_prompts'])
            = (to_jsonb(old) - derived - array['payload', 'private_prompts']) then
        return new;
    end if;
    if tg_op = 'UPDATE'
        and (to_jsonb(new) - derived - noted) = (to_jsonb(old) - derived - noted)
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
    case when s.id is null then w.name else s.name end as name,
    case when s.id is null then w.blurb else s.blurb end as blurb,
    case when s.id is null then w.tags else s.tags end as tags,
    case when s.id is null then w.cover_media_id else s.cover_media_id end as cover_media_id,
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
    w.published_version_id,
    case when s.id is null then w.look else s.look end as look
  from works w
  left join work_versions s on s.id = w.published_version_id;

create or replace view work_public.work_media as
select m.id, m.work_id, m.role, m.width, m.height, m.created_at, m.blob_id, m.is_extracted,
    true as is_current
from work_media m join works w on w.id = m.work_id
where w.published_version_id is null and m.is_current
   or exists (select 1 from work_version_media r
               where r.version_id = w.published_version_id and r.media_id = m.id);

create or replace view work_public.work_blocks as
select b.id, b.work_id, b.definition, b.title, b.position, b.hidden, b.layout, b.width, b.elements
  from work_blocks b join works w on w.id = b.work_id
 where w.published_version_id is null
union all
select r.id, w.id as work_id, r.definition, r.title, r.position, r.hidden, r.layout, r.width, r.elements
  from works w
  join work_versions s on s.id = w.published_version_id
  cross join lateral jsonb_array_elements(s.payload -> 'blocks') b(value)
  cross join lateral jsonb_populate_record(null::work_blocks, b.value) r;

drop function work_file_fields(text);

-- +goose Down
create function work_file_fields(work_type text) returns text[] language sql immutable as $$
    select case work_type
        when 'character' then array['cover', 'name']
        when 'lorebook' then array['name']
        when 'pack' then array['cover', 'name']
        when 'preset' then array['blurb', 'name']
        when 'theme' then array['blurb', 'name']
        else array[]::text[]
    end
$$;

drop view work_public.works;

create view work_public.works as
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

create or replace view work_public.work_media as
select m.id, m.work_id, m.role, m.width, m.height, m.created_at, m.blob_id, m.is_extracted,
    true as is_current
from work_media m join works w on w.id = m.work_id
where case
    when w.published_version_id is null
      or (m.role in ('avatar', 'avatar_alt') and not 'cover' = any(work_file_fields(w.type)))
    then m.is_current
    else exists (select 1 from work_version_media r
                  where r.version_id = w.published_version_id and r.media_id = m.id)
end;

create or replace view work_public.work_blocks as
select b.* from public.work_blocks b join public.works w on w.id = b.work_id
where w.published_version_id is null
union all
select r.id, w.id as work_id, r.definition,
    case when live.id is null then r.title else live.title end as title,
    coalesce(live.position, r.position) as position,
    coalesce(live.hidden, r.hidden) as hidden,
    r.layout, coalesce(live.width, r.width) as width, r.elements
from public.works w join public.work_versions s on s.id = w.published_version_id
cross join lateral jsonb_array_elements(s.payload->'blocks') b
cross join lateral jsonb_populate_record(null::public.work_blocks, b.value) r
left join public.work_blocks live on live.id = r.id and live.work_id = w.id;

alter table work_versions
    drop column tags,
    drop column look;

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

CREATE OR REPLACE FUNCTION guard_work_version_media()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
    if tg_op = 'INSERT' then
        if exists (select 1 from work_versions where id = new.version_id
            and payload->'media_ids' @> to_jsonb(array[new.media_id])) then
            return new;
        end if;
    elsif tg_op = 'DELETE' and not exists (
        select 1 from work_versions where id = old.version_id
    ) then
        return old;
    end if;
    raise exception 'Published media references are immutable';
end;
$function$;

CREATE OR REPLACE FUNCTION record_work_version(target uuid, baseline boolean, given_summary text, given_notes text, given_label text)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
declare
    owned works%rowtype;
    recorded uuid;
    pictures uuid[];
begin
    select * into owned from works where id = target for update;
    if not found or owned.lifecycle <> 'published'
        or (owned.deleted_at is not null and owned.recoverable_until <= now()) then
        return null;
    end if;

    select coalesce(array_agg(distinct media_id), '{}'::uuid[]) into pictures from (
        select id as media_id from work_media where work_id = target and is_current
        union select owned.cover_media_id where owned.cover_media_id is not null
        union select (value #>> '{}')::uuid from work_blocks,
            lateral jsonb_path_query(elements, '$[*] ? (@.type == "image_set").content.images[*].mediaId') value
            where work_id = target
    ) referenced;
    perform 1 from work_media where id = any(pictures) for share;

    insert into work_versions
        (work_id, number, initial_recorded, version_label,
         original_file_id, payload, private_prompts, summary, notes)
    values (target,
        (select coalesce(max(number), 0) + 1 from work_versions where work_id = target),
        baseline, coalesce(given_label, owned.work_version),
        owned.original_file_id,
        jsonb_build_object(
            'schema_version', 1,
            'type', owned.type, 'name', owned.name, 'blurb', owned.blurb,
            'tags', owned.tags, 'is_nsfw', owned.is_nsfw,
            'work_version', owned.work_version, 'credited_author', owned.credited_author,
            'nickname', owned.nickname, 'original_format', owned.original_format,
            'cover_media_id', owned.cover_media_id,
            'media_ids', pictures,
            'blocks', coalesce((select jsonb_agg(to_jsonb(b) - 'work_id' order by b.position)
                from work_blocks b where b.work_id = target), '[]'::jsonb),
            'preserved_data', coalesce((select jsonb_agg(jsonb_build_object(
                'id', p.id, 'owner_type', p.owner_type, 'owner_id', p.owner_id,
                'namespace', p.namespace, 'payload', p.payload::text) order by p.id)
                from work_preserved_data p where p.work_id = target), '[]'::jsonb)),
        coalesce((select jsonb_agg(to_jsonb(p) - 'work_id' order by p.owner_type, p.owner_id)
            from private_prompts p where p.work_id = target), '[]'::jsonb),
        coalesce(given_summary, ''), coalesce(given_notes, ''))
    returning id into recorded;

    insert into work_version_media (version_id, work_id, media_id)
    select recorded, target, unnest(pictures);

    update works set published_version_id = recorded where id = target;
    return recorded;
end;
$function$;
-- +goose StatementEnd

drop function text_list(jsonb);
drop function update_published_page(uuid);
drop function work_payload(works, uuid[]);
drop function work_private_prompts(uuid);
drop function work_pictures(uuid);

alter table works drop column look;
