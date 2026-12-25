-- +goose Up
update blog_categories set label = 'News' where slug = 'announcement' and label = 'Announcement';
update blog_categories set label = 'Updates' where slug = 'release' and label = 'Release';
update blog_categories set label = 'Guides' where slug = 'article' and label = 'Article';

alter table posts drop constraint posts_title_check;
alter table posts add constraint posts_title_check check (char_length(title) <= 160);
alter table posts drop constraint posts_header_alt_check;
alter table posts add constraint posts_header_alt_check check (header_alt is null or char_length(header_alt) <= 300);
alter table post_revisions drop constraint post_revisions_header_alt_check;
alter table post_revisions add constraint post_revisions_header_alt_check
    check (header_alt is null or char_length(header_alt) <= 300);
alter table post_unpublishings drop constraint post_unpublishings_reason_check;
alter table post_unpublishings add constraint post_unpublishings_reason_check check (char_length(reason) <= 500);

delete from discord_webhooks where owner_id is null;
drop index discord_webhooks_blog;
alter table discord_webhooks alter column owner_id set not null;
alter table post_schedules drop column post_to_discord;
alter table post_schedules add column tell_everyone boolean not null default false;

alter table notification_events add column post_id uuid references posts (id) on delete cascade;
alter table notifications add column post_id uuid references posts (id) on delete cascade;
create index notifications_post_idx on notifications (post_id) where post_id is not null;
alter table notification_events drop constraint notification_events_hearer_check;
alter table notification_events add constraint notification_events_hearer_check
    check (account_id is not null or work_id is not null or post_id is not null);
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
alter table stopped_notifications drop constraint stopped_notifications_type_check;
alter table stopped_notifications add constraint stopped_notifications_type_check
    check (type in ('work_recommended', 'post_published'));

drop view inbox_entries;
create view inbox_entries as
select id, account_id, type, work_id, words, created_at, read_at, update_count, by_id, post_id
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
        ))
   and (entry.type <> 'post_published'
        or exists (
            select 1 from posts as post
             where post.id = entry.post_id and post.status = 'published' and post.deleted_at is null
        ));

-- +goose Down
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

delete from stopped_notifications where type = 'post_published';
delete from notifications where type = 'post_published';
delete from notification_events where type = 'post_published';
alter table stopped_notifications drop constraint stopped_notifications_type_check;
alter table stopped_notifications add constraint stopped_notifications_type_check check (type in ('work_recommended'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed'));
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed'));
alter table notification_events drop constraint notification_events_hearer_check;
alter table notification_events add constraint notification_events_hearer_check
    check (account_id is not null or work_id is not null);
alter table notifications drop column post_id;
alter table notification_events drop column post_id;

alter table post_schedules drop column tell_everyone;
alter table post_schedules add column post_to_discord boolean not null default true;
alter table discord_webhooks alter column owner_id drop not null;
create unique index discord_webhooks_blog on discord_webhooks ((owner_id is null)) where owner_id is null;

update post_unpublishings set reason = 'No reason given.' where reason = '';
alter table post_unpublishings drop constraint post_unpublishings_reason_check;
alter table post_unpublishings add constraint post_unpublishings_reason_check
    check (char_length(reason) >= 1 and char_length(reason) <= 500);
update posts set header_alt = 'Picture' where header_media_id is not null and coalesce(header_alt, '') = '';
update post_revisions set header_alt = 'Picture' where header_media_id is not null and coalesce(header_alt, '') = '';
alter table post_revisions drop constraint post_revisions_header_alt_check;
alter table post_revisions add constraint post_revisions_header_alt_check
    check (header_media_id is null or char_length(coalesce(header_alt, '')) between 1 and 300);
alter table posts drop constraint posts_header_alt_check;
alter table posts add constraint posts_header_alt_check
    check (header_media_id is null or char_length(coalesce(header_alt, '')) between 1 and 300);
update posts set title = 'Untitled post' where title = '';
alter table posts drop constraint posts_title_check;
alter table posts add constraint posts_title_check check (char_length(title) between 1 and 160);

update blog_categories set label = 'Announcement' where slug = 'announcement' and label = 'News';
update blog_categories set label = 'Release' where slug = 'release' and label = 'Updates';
update blog_categories set label = 'Article' where slug = 'article' and label = 'Guides';
