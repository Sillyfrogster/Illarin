-- +goose Up
create table setups (
    id                uuid primary key default gen_random_uuid(),
    maker_id          uuid not null references users (id) on delete cascade,
    place             text not null default 'draft' constraint setups_place_check check (place in ('draft', 'listed', 'unlisted')),
    created_at        timestamptz not null default now(),
    published_at      timestamptz,
    deleted_at        timestamptz,
    taken_down_at     timestamptz,
    taken_down_by     uuid references users (id) on delete set null,
    taken_down_reason text,
    takedown_asked_at timestamptz,
    takedown_final    boolean not null default false,
    constraint setups_published_check check ((place = 'draft') = (published_at is null)),
    constraint setups_taken_down_check check (
        (taken_down_at is null) = (taken_down_reason is null)
        and (taken_down_at is not null or (taken_down_by is null and takedown_asked_at is null and not takedown_final)))
);
create index setups_maker_idx on setups (maker_id, created_at desc);
create index setups_deleted_idx on setups (deleted_at) where deleted_at is not null;
create index setups_taken_down_idx on setups (taken_down_at desc) where taken_down_at is not null;

-- a published setup has two pages: the live one readers see, and the one its maker edits
create table setup_pages (
    setup_id uuid not null references setups (id) on delete cascade,
    live     boolean not null,
    name     text not null default '' constraint setup_pages_name_check check (char_length(name) <= 80),
    note     text not null default '' constraint setup_pages_note_check check (char_length(note) <= 5000),
    primary key (setup_id, live)
);

-- work_id has no foreign key, because a place outlives its work and the maker still reads what was there
create table setup_items (
    setup_id  uuid not null,
    live      boolean not null,
    position  integer not null,
    work_id   uuid not null,
    work_name text not null,
    work_type text not null,
    words     text not null default '' constraint setup_items_words_check check (char_length(words) <= 5000),
    primary key (setup_id, live, work_id),
    foreign key (setup_id, live) references setup_pages (setup_id, live) on delete cascade
);
create index setup_items_work_idx on setup_items (work_id) where live;

create table setups_hidden_on_works (
    setup_id uuid not null references setups (id) on delete cascade,
    work_id  uuid not null references works (id) on delete cascade,
    primary key (setup_id, work_id)
);
create index setups_hidden_on_works_work_idx on setups_hidden_on_works (work_id);

create table works_without_setups (
    work_id uuid primary key references works (id) on delete cascade
);

-- works whose creator was already told about a setup
create table setup_works_told (
    setup_id uuid not null references setups (id) on delete cascade,
    work_id  uuid not null references works (id) on delete cascade,
    primary key (setup_id, work_id)
);
create index setup_works_told_work_idx on setup_works_told (work_id);

-- the setups anyone with the link can open
create view linked_setups as
select setup.id, setup.maker_id, setup.place, setup.created_at, setup.published_at, page.name, page.note
  from setups setup
  join setup_pages page on page.setup_id = setup.id and page.live
  join users maker on maker.id = setup.maker_id and maker.closing_since is null
 where setup.place <> 'draft' and setup.deleted_at is null and setup.taken_down_at is null;

-- whether a published setup has edits readers can't see yet
create function setup_has_edits(target uuid) returns boolean language sql stable as $$
    select exists (select from setup_pages edits join setup_pages shown on shown.setup_id = edits.setup_id and shown.live
                    where edits.setup_id = target and not edits.live
                      and ((edits.name, edits.note) <> (shown.name, shown.note)
                           or array(select (work_id, words)::text from setup_items where setup_id = target and not live order by position)
                           <> array(select (work_id, words)::text from setup_items where setup_id = target and live order by position)))
$$;

-- what staff can take down, with a setup as a type of its own
create view staff_subjects as
select id, name, type, owner_id, cover_media_id, is_nsfw, lifecycle, created_at, deleted_at,
       taken_down_at, taken_down_by, taken_down_reason, takedown_asked_at, takedown_final, adult_by_staff
  from shown_works
union all
select setup.id, coalesce(live.name, drafted.name), 'setup', setup.maker_id, null,
       exists (select from setup_items item join listed_works work on work.id = item.work_id
                where item.setup_id = setup.id and item.live and work.is_nsfw),
       case when setup.place = 'draft' then 'draft' else 'published' end, setup.created_at, setup.deleted_at,
       setup.taken_down_at, setup.taken_down_by, setup.taken_down_reason, setup.takedown_asked_at, setup.takedown_final, false
  from setups setup
  join setup_pages drafted on drafted.setup_id = setup.id and not drafted.live
  left join setup_pages live on live.setup_id = setup.id and live.live;

alter table cases add column setup_id uuid references setups (id) on delete cascade;
alter table cases add constraint cases_one_subject_check check (work_id is null or setup_id is null);
create index cases_setup_id_idx on cases (setup_id);
create unique index cases_open_setup_idx on cases (setup_id) where closed_at is null and setup_id is not null;
drop index cases_open_profile_idx;
create unique index cases_open_profile_idx on cases (account_id)
    where closed_at is null and work_id is null and setup_id is null;

alter table staff_record add column setup_id uuid references setups (id) on delete set null;
create index staff_record_setup_id_idx on staff_record (setup_id);

alter table notification_events add column setup_id uuid references setups (id) on delete cascade;
alter table notifications add column setup_id uuid references setups (id) on delete cascade;
create index notifications_setup_idx on notifications (setup_id) where setup_id is not null;
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed', 'post_published',
                    'work_in_setup', 'setup_taken_down', 'setup_restored', 'setup_kept_down'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed', 'post_published',
                    'work_in_setup', 'setup_taken_down', 'setup_restored', 'setup_kept_down'));
alter table stopped_notifications drop constraint stopped_notifications_type_check;
alter table stopped_notifications add constraint stopped_notifications_type_check
    check (type in ('work_recommended', 'post_published', 'work_in_setup'));

drop view inbox_entries;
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
         where post.id = entry.post_id and post.status = 'published' and post.deleted_at is null))
   and (entry.type <> 'work_in_setup' or exists (
        select 1 from linked_setups setup
          join setup_items item on item.setup_id = setup.id and item.live
         where setup.id = entry.setup_id and item.work_id = entry.work_id));

-- +goose Down
drop view inbox_entries;
delete from notifications where type in ('work_in_setup', 'setup_taken_down', 'setup_restored', 'setup_kept_down');
delete from notification_events where type in ('work_in_setup', 'setup_taken_down', 'setup_restored', 'setup_kept_down');
delete from stopped_notifications where type = 'work_in_setup';
alter table stopped_notifications drop constraint stopped_notifications_type_check;
alter table stopped_notifications add constraint stopped_notifications_type_check
    check (type in ('work_recommended', 'post_published'));
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed', 'post_published'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed', 'post_published'));
alter table notifications drop column setup_id;
alter table notification_events drop column setup_id;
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

alter table staff_record drop column setup_id;
delete from cases where setup_id is not null;
drop index cases_open_profile_idx;
alter table cases drop column setup_id;
create unique index cases_open_profile_idx on cases (account_id) where closed_at is null and work_id is null;

drop view staff_subjects;
drop view linked_setups;
drop function setup_has_edits(uuid);
drop table setup_works_told;
drop table works_without_setups;
drop table setups_hidden_on_works;
drop table setup_items;
drop table setup_pages;
drop table setups;
