-- +goose Up
alter table notification_events drop constraint notification_events_type_check;
alter table notification_events add constraint notification_events_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed', 'post_published',
                    'work_in_setup', 'setup_taken_down', 'setup_restored', 'setup_kept_down', 'support_given'));
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
    check (type in ('work_taken_down', 'work_restored', 'work_updated', 'work_published', 'profile_restricted', 'profile_restored', 'github_release_held',
                    'work_kept_down', 'work_marked_adult', 'work_unmarked_adult', 'report_acted', 'report_cleared', 'work_erased',
                    'work_recommended', 'delivery_failed', 'post_published',
                    'work_in_setup', 'setup_taken_down', 'setup_restored', 'setup_kept_down', 'support_given'));

-- +goose Down
delete from notifications where type = 'support_given';
delete from notification_events where type = 'support_given';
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
