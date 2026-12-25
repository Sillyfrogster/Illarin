-- +goose Up
alter table work_media drop constraint work_media_role_check;
alter table work_media add constraint work_media_role_check
    check (role in ('avatar', 'expression', 'gallery', 'avatar_alt', 'perspective_layer', 'pack_item', 'notes'));

-- +goose Down
delete from work_version_media where media_id in (select id from work_media where role = 'notes');
delete from work_media where role = 'notes';
alter table work_media drop constraint work_media_role_check;
alter table work_media add constraint work_media_role_check
    check (role in ('avatar', 'expression', 'gallery', 'avatar_alt', 'perspective_layer', 'pack_item'));
