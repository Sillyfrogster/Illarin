-- +goose Up
alter table users add column is_owner boolean not null default false;
alter table users add constraint users_owner_is_admin_check check (not is_owner or role = 'admin');
create unique index users_one_owner_idx on users (is_owner) where is_owner;

alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'add_admin', 'remove_admin', 'change_alerts', 'erase_work',
    'settle_request', 'refuse_request', 'ask_sender', 'pass_request', 'accept_court_case', 'refuse_court_case'
));

-- +goose Down
delete from staff_record where action in ('add_admin', 'remove_admin');
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'change_alerts', 'erase_work',
    'settle_request', 'refuse_request', 'ask_sender', 'pass_request', 'accept_court_case', 'refuse_court_case'
));
alter table users drop column is_owner;
