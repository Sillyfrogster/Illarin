-- +goose Up
alter table notification_events add column by_id uuid references users (id) on delete cascade;
alter table notifications add column by_id uuid references users (id) on delete cascade;

alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed'));

create table stopped_notifications (
    account_id uuid not null references users (id) on delete cascade,
    type       text not null check (type in ('work_recommended')),
    primary key (account_id, type)
);

drop view inbox_entries;
create view inbox_entries as
select id, account_id, type, work_id, words, created_at, read_at, update_count, by_id
  from notifications as entry
 where (entry.work_id is null
        or exists (
            select 1
              from works as subject
             where subject.id = entry.work_id
               and (subject.owner_id = entry.account_id
                    or (subject.deleted_at is null and subject.taken_down_at is null))
        ))
   and (entry.type <> 'work_recommended'
        or exists (
            select 1
              from profile_recommendations as recommendation
              join users as person on person.id = recommendation.user_id
             where recommendation.user_id = entry.by_id and recommendation.work_id = entry.work_id
               and person.closing_since is null
               and not exists (select 1 from restricted_profiles where user_id = person.id)
        ));

-- +goose Down
drop view inbox_entries;
create view inbox_entries as
select id, account_id, type, work_id, words, created_at, read_at, update_count
  from notifications as entry
 where entry.work_id is null
    or exists (
        select 1
          from works as subject
         where subject.id = entry.work_id
           and (subject.owner_id = entry.account_id
                or (subject.deleted_at is null and subject.taken_down_at is null))
    );

drop table stopped_notifications;

delete from notifications where type in ('work_recommended', 'delivery_failed');
delete from notification_events where type in ('work_recommended', 'delivery_failed');
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased'));

alter table notifications drop column by_id;
alter table notification_events drop column by_id;
