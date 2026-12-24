-- +goose Up

-- both held a work back when it was deleted for good
alter table upload_operations drop constraint upload_operations_work_id_fkey;
alter table upload_operations add constraint upload_operations_work_id_fkey
    foreign key (work_id) references works (id) on delete cascade;
alter table download_records drop constraint download_records_original_file_fk;

alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'change_alerts', 'erase_work'
));

alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in (
    'work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted',
    'profile_restored', 'github_release_held', 'work_kept_down', 'work_marked_adult',
    'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased'
));
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check check (type in (
    'work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted',
    'profile_restored', 'github_release_held', 'work_kept_down', 'work_marked_adult',
    'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased'
));

-- +goose Down
delete from notifications where type = 'work_erased';
delete from notification_events where type = 'work_erased';
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in (
    'work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted',
    'profile_restored', 'github_release_held', 'work_kept_down', 'work_marked_adult',
    'work_unmarked_adult', 'report_acted', 'report_cleared'
));
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check check (type in (
    'work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted',
    'profile_restored', 'github_release_held', 'work_kept_down', 'work_marked_adult',
    'work_unmarked_adult', 'report_acted', 'report_cleared'
));
delete from staff_record where action = 'erase_work';
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'change_alerts'
));
alter table download_records add constraint download_records_original_file_fk
    foreign key (original_file_id, work_id) references work_original_files (id, work_id) not valid;
alter table upload_operations drop constraint upload_operations_work_id_fkey;
alter table upload_operations add constraint upload_operations_work_id_fkey
    foreign key (work_id) references works (id);
