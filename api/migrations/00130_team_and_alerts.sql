-- +goose Up
alter table users add column staff_since timestamptz;

alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'change_alerts'
));

-- where staff hear about new reports, and about things that break
create table alert_channels (
    kind    text primary key constraint alert_channels_kind_check check (kind in ('reports', 'trouble')),
    discord bytea,
    email   text
);
insert into alert_channels (kind) values ('reports'), ('trouble');

-- an alert with a key is posted once a day at most
create table alert_posts (
    id         uuid primary key default gen_random_uuid(),
    kind       text not null references alert_channels (kind),
    via        text not null constraint alert_posts_via_check check (via in ('discord', 'email')),
    key        text not null default '',
    title      text not null,
    line       text not null,
    path       text not null,
    tries      integer not null default 0,
    due_at     timestamptz not null default now(),
    sent_at    timestamptz,
    failed_at  timestamptz,
    created_at timestamptz not null default now()
);
create index alert_posts_due_idx on alert_posts (due_at) where sent_at is null and failed_at is null;
create index alert_posts_key_idx on alert_posts (key, created_at) where key <> '';

-- +goose Down
drop table alert_posts;
drop table alert_channels;
delete from staff_record where action in ('add_moderator', 'remove_moderator', 'change_alerts');
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account'
));
alter table users drop column staff_since;
