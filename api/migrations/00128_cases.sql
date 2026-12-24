-- +goose Up

-- A creator may ask once per takedown for another look. A final takedown freezes the work.
alter table works add column takedown_asked_at timestamptz;
alter table works add column takedown_final boolean not null default false;
alter table works add column adult_by_staff boolean not null default false;
alter table works add constraint works_takedown_steps_check
    check (taken_down_at is not null or (takedown_asked_at is null and not takedown_final));

-- the takedown stays when the staff member who made it deletes their account
alter table works drop constraint works_taken_down_check;
alter table works add constraint works_taken_down_check check (
    (taken_down_at is null) = (taken_down_reason is null) and (taken_down_at is not null or taken_down_by is null)
);

create or replace view work_public.works as
 SELECT w.id,
    w.type,
        CASE
            WHEN s.id IS NULL THEN w.original_file_id
            ELSE s.original_file_id
        END AS original_file_id,
    w.owner_id,
        CASE
            WHEN s.id IS NULL THEN w.name
            ELSE s.name
        END AS name,
        CASE
            WHEN s.id IS NULL THEN w.blurb
            ELSE s.blurb
        END AS blurb,
        CASE
            WHEN s.id IS NULL THEN w.tags
            ELSE s.tags
        END AS tags,
        CASE
            WHEN s.id IS NULL THEN w.cover_media_id
            ELSE s.cover_media_id
        END AS cover_media_id,
        CASE
            WHEN w.adult_by_staff THEN true
            WHEN s.id IS NULL THEN w.is_nsfw
            ELSE s.is_nsfw
        END AS is_nsfw,
    w.visibility,
    w.created_at,
    w.updated_at,
    w.indexed_at,
    w.taken_down_at,
    w.taken_down_by,
    w.taken_down_reason,
    w.deleted_at,
    w.recoverable_until,
    w.lifecycle,
        CASE
            WHEN s.id IS NULL THEN w.work_version
            ELSE s.payload ->> 'work_version'::text
        END AS work_version,
        CASE
            WHEN s.id IS NULL THEN w.credited_author
            ELSE s.payload ->> 'credited_author'::text
        END AS credited_author,
        CASE
            WHEN s.id IS NULL THEN w.nickname
            ELSE s.payload ->> 'nickname'::text
        END AS nickname,
        CASE
            WHEN s.id IS NULL THEN w.original_format
            ELSE s.payload ->> 'original_format'::text
        END AS original_format,
    s.number AS version_number,
    w.published_version_id,
        CASE
            WHEN s.id IS NULL THEN w.look
            ELSE s.look
        END AS look,
    w.adult_by_staff,
    w.takedown_asked_at,
    w.takedown_final
   FROM works w
     LEFT JOIN work_versions s ON s.id = w.published_version_id;

-- +goose StatementBegin
create function reads_taken_down(viewer uuid) returns boolean
language sql stable as $$
    select exists (select from public.users where id = viewer and role in ('moderator', 'admin') and two_step_since is not null)
$$;
-- +goose StatementEnd

-- One thing staff decide: every report about a work or a profile, or a creator asking for another look.
create table cases (
    id          uuid primary key default gen_random_uuid(),
    account_id  uuid references users (id) on delete cascade,
    work_id     uuid references works (id) on delete cascade,
    opened_at   timestamptz not null default now(),
    again_note  text,
    passed_by   uuid references users (id) on delete set null,
    passed_note text,
    passed_at   timestamptz,
    outcome     text constraint cases_outcome_check
        check (outcome in ('cleared', 'taken_down', 'marked_adult', 'restored', 'kept_down', 'restricted')),
    closed_by   uuid references users (id) on delete set null,
    closed_at   timestamptz,
    constraint cases_subject_check check (account_id is not null or work_id is not null),
    constraint cases_closed_check check ((outcome is null) = (closed_at is null))
);
create unique index cases_open_work_idx on cases (work_id) where closed_at is null and work_id is not null;
create unique index cases_open_profile_idx on cases (account_id) where closed_at is null and work_id is null;
create index cases_account_id_idx on cases (account_id);
create index cases_work_id_idx on cases (work_id);
create index cases_closed_at_idx on cases (closed_at desc);

insert into cases (account_id, opened_at) select profile_id, min(created_at) from reports group by profile_id;
alter table reports add column case_id uuid references cases (id) on delete cascade;
alter table reports add column original text not null default '';
update reports set case_id = cases.id from cases where cases.account_id = reports.profile_id;
delete from reports older using reports newer
 where older.case_id = newer.case_id and older.reporter_id = newer.reporter_id
   and (older.created_at, older.id) < (newer.created_at, newer.id);
alter table reports alter column case_id set not null;
alter table reports drop column profile_id;
alter table reports add constraint reports_case_reporter_key unique (case_id, reporter_id);
alter table reports drop constraint reports_reason_check;
alter table reports add constraint reports_reason_check
    check (reason in ('minors', 'person', 'harassment', 'stolen', 'impersonation', 'spam', 'other', 'harmful', 'adult'));

alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check
    check (action in ('restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
                      'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on'));

alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared'));

-- +goose Down
delete from notifications where type in ('work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared');
delete from notification_events where type in ('work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared');
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held'));

delete from staff_record where action in ('keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on');
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check
    check (action in ('restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step'));

alter table reports add column profile_id uuid references users (id) on delete cascade;
update reports set profile_id = cases.account_id from cases where cases.id = reports.case_id and cases.work_id is null;
delete from reports where profile_id is null;
alter table reports alter column profile_id set not null;
alter table reports drop constraint reports_reason_check;
alter table reports add constraint reports_reason_check
    check (reason in ('minors', 'person', 'harassment', 'stolen', 'impersonation', 'spam', 'other'));
alter table reports drop column case_id;
alter table reports drop column original;
create index reports_profile_id_idx on reports (profile_id);
drop table cases;
drop function reads_taken_down(uuid);

drop view work_public.works;
create view work_public.works as
 SELECT w.id,
    w.type,
        CASE
            WHEN s.id IS NULL THEN w.original_file_id
            ELSE s.original_file_id
        END AS original_file_id,
    w.owner_id,
        CASE
            WHEN s.id IS NULL THEN w.name
            ELSE s.name
        END AS name,
        CASE
            WHEN s.id IS NULL THEN w.blurb
            ELSE s.blurb
        END AS blurb,
        CASE
            WHEN s.id IS NULL THEN w.tags
            ELSE s.tags
        END AS tags,
        CASE
            WHEN s.id IS NULL THEN w.cover_media_id
            ELSE s.cover_media_id
        END AS cover_media_id,
        CASE
            WHEN s.id IS NULL THEN w.is_nsfw
            ELSE s.is_nsfw
        END AS is_nsfw,
    w.visibility,
    w.created_at,
    w.updated_at,
    w.indexed_at,
    w.taken_down_at,
    w.taken_down_by,
    w.taken_down_reason,
    w.deleted_at,
    w.recoverable_until,
    w.lifecycle,
        CASE
            WHEN s.id IS NULL THEN w.work_version
            ELSE s.payload ->> 'work_version'::text
        END AS work_version,
        CASE
            WHEN s.id IS NULL THEN w.credited_author
            ELSE s.payload ->> 'credited_author'::text
        END AS credited_author,
        CASE
            WHEN s.id IS NULL THEN w.nickname
            ELSE s.payload ->> 'nickname'::text
        END AS nickname,
        CASE
            WHEN s.id IS NULL THEN w.original_format
            ELSE s.payload ->> 'original_format'::text
        END AS original_format,
    s.number AS version_number,
    w.published_version_id,
        CASE
            WHEN s.id IS NULL THEN w.look
            ELSE s.look
        END AS look
   FROM works w
     LEFT JOIN work_versions s ON s.id = w.published_version_id;
alter table works drop constraint works_taken_down_check;
alter table works add constraint works_taken_down_check check (
    (taken_down_at is null and taken_down_by is null and taken_down_reason is null)
    or (taken_down_at is not null and taken_down_by is not null and taken_down_reason is not null)
) not valid;
alter table works drop constraint works_takedown_steps_check;
alter table works drop column adult_by_staff;
alter table works drop column takedown_final;
alter table works drop column takedown_asked_at;
