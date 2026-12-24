-- +goose Up

-- a suspension without an end lasts until an admin ends it
create table account_locks (
    user_id   uuid primary key references users (id) on delete cascade,
    closed    boolean not null,
    reason    text not null,
    locked_by uuid references users (id) on delete set null,
    locked_at timestamptz not null default now(),
    until     timestamptz,
    may_copy  boolean not null default true,
    constraint account_locks_until_check check (not closed or until is null)
);

create view active_locks as
select * from account_locks where until is null or until > now();

-- a hash of the email address or Discord id of an account that staff closed
create table barred_sign_ups (
    hash      bytea primary key,
    barred_at timestamptz not null default now()
);

alter table staff_record add column until timestamptz;
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account'
));

alter table cases drop constraint cases_outcome_check;
alter table cases add constraint cases_outcome_check check (outcome in (
    'cleared', 'taken_down', 'marked_adult', 'restored', 'kept_down', 'restricted', 'suspended', 'closed'
));

-- +goose Down
delete from staff_record where action in ('suspend', 'end_suspension', 'close_account', 'reopen_account');
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on'
));
alter table staff_record drop column until;
update cases set outcome = 'restricted' where outcome in ('suspended', 'closed');
alter table cases drop constraint cases_outcome_check;
alter table cases add constraint cases_outcome_check check (outcome in (
    'cleared', 'taken_down', 'marked_adult', 'restored', 'kept_down', 'restricted'
));
drop table barred_sign_ups;
drop view active_locks;
drop table account_locks;
