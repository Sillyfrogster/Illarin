-- +goose Up
alter table work_media add column moves boolean not null default false;
alter table profile_media add column moves boolean not null default false;
alter table users add column site_color text not null default 'violet';

alter table work_media drop constraint work_media_role_check;
alter table work_media add constraint work_media_role_check check (role in (
    'avatar', 'expression', 'gallery', 'avatar_alt', 'perspective_layer', 'pack_item', 'notes', 'display_cover'
));
create index work_media_display_cover_idx on work_media (work_id) where role = 'display_cover';

create view display_covers as
select kept.version_id, media.id as media_id, media.width, media.height, media.moves,
       work.owner_id in (select user_id from supporters where active) as shown
  from work_media media
  join work_version_media kept on kept.media_id = media.id
  join works work on work.id = media.work_id
 where media.role = 'display_cover' and media.blob_id is not null;

-- +goose Down
drop view display_covers;
drop index work_media_display_cover_idx;
alter table work_media disable trigger user;
alter table work_version_media disable trigger user;
delete from work_version_media where media_id in (select id from work_media where role = 'display_cover');
delete from work_media where role = 'display_cover';
alter table work_version_media enable trigger user;
alter table work_media enable trigger user;
alter table work_media drop constraint work_media_role_check;
alter table work_media add constraint work_media_role_check check (role in (
    'avatar', 'expression', 'gallery', 'avatar_alt', 'perspective_layer', 'pack_item', 'notes'
));
alter table users drop column site_color;
alter table profile_media drop column moves;
alter table work_media drop column moves;
