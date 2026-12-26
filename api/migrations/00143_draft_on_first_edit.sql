-- +goose Up
-- what the owner of a work edits: its draft, or what is published until they change something
create function working_of(work uuid) returns uuid language sql stable as
$$ select coalesce(draft_of(id), published_version_id) from works where id = work $$;

create or replace view drafted_works as
select w.id, w.type, w.owner_id, v.id as version_id, v.name, v.blurb, v.tags, v.cover_media_id,
       v.is_nsfw, v.creator_notes, v.look, v.work_version, v.credited_author, v.nickname,
       v.original_format, v.original_file_id, v.formats, w.visibility, w.lifecycle,
       w.published_version_id, w.adult_by_staff, w.created_at, w.updated_at,
       w.taken_down_at, w.taken_down_by, w.taken_down_reason, w.takedown_asked_at, w.takedown_final,
       w.deleted_at, w.recoverable_until
  from works w
  join work_versions v on v.id = coalesce(draft_of(w.id), w.published_version_id);

-- +goose StatementBegin
-- gives a published work a draft to edit, unless it has one
create function start_draft(target uuid) returns void language plpgsql as $$
declare
    published uuid;
    started uuid;
begin
    select published_version_id into published from works where id = target for update;
    if published is null or draft_of(target) is not null then
        return;
    end if;
    insert into work_versions (work_id) values (target) returning id into started;
    perform copy_work_version(published, started);
end;
$$;

-- gives the draft the next number and shows it to readers
create or replace function publish_draft(target uuid, given_summary text, given_notes text, given_label text)
returns uuid language plpgsql as $$
declare
    owned works%rowtype;
    drafted uuid;
begin
    select * into owned from works where id = target for update;
    drafted := draft_of(target);
    if drafted is null or owned.lifecycle <> 'published'
        or (owned.deleted_at is not null and owned.recoverable_until <= now()) then
        return null;
    end if;
    perform 1 from work_media where id = any(version_pictures(drafted)) for share;
    insert into work_version_media (version_id, work_id, media_id)
    select drafted, target, unnest(version_pictures(drafted)) on conflict do nothing;

    update work_versions
       set number = (select coalesce(max(number), 0) + 1 from work_versions where work_id = target),
           recorded_at = now(), version_label = coalesce(given_label, work_version),
           summary = coalesce(given_summary, ''), notes = coalesce(given_notes, '')
     where id = drafted;
    update works set published_version_id = drafted where id = target;
    return drafted;
end;
$$;

-- shows readers the draft's page under the version they already have
create or replace function update_published_page(target uuid) returns uuid language plpgsql as $$
declare
    published uuid;
    drafted uuid;
begin
    select published_version_id into published from works where id = target for update;
    drafted := draft_of(target);
    if published is null or drafted is null then
        return null;
    end if;
    perform 1 from work_media where id = any(version_pictures(drafted)) for share;
    perform set_config('illarin.updating_page', 'on', true);
    perform copy_work_version(drafted, published);
    perform set_config('illarin.updating_page', 'off', true);
    delete from work_versions where id = drafted;
    update works set updated_at = now() where id = target;
    return published;
end;
$$;

create or replace function private_prompts_need_an_allowed_app() returns trigger language plpgsql as $$
declare
    changed jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    checked uuid := coalesce((changed ->> 'work_id')::uuid,
        (select work_id from work_versions where id = (changed ->> 'version_id')::uuid));
    has_prompts boolean := exists (select 1 from work_private_prompts where version_id = working_of(checked));
    has_apps boolean := exists (select 1 from private_prompt_apps where work_id = checked);
begin
    if working_of(checked) is null or has_prompts = has_apps then
        return null;
    end if;
    if has_prompts then
        raise exception 'private prompts need an allowed app';
    end if;
    raise exception 'allowed apps need private prompts';
end;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
do $$
begin
    raise exception 'published works no longer keep a draft; restore a backup to go back';
end;
$$;
-- +goose StatementEnd
