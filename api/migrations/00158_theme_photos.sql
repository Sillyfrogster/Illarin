-- +goose Up
create table theme_photos (
    id         uuid primary key,
    work_id    uuid not null references works (id) on delete cascade,
    version_id uuid not null references work_versions (id) on delete cascade,
    screen     text not null check (screen in ('chat', 'home')),
    device     text not null check (device in ('desktop', 'phone')),
    mode       text not null check (mode in ('dark', 'light')),
    blob_id    uuid not null references blobs (id),
    width      integer not null,
    height     integer not null,
    unique (work_id, screen, device, mode)
);
create index theme_photos_blob_idx on theme_photos (blob_id);
create index theme_photos_version_idx on theme_photos (version_id);

create table theme_photo_tries (
    work_id     uuid primary key references works (id) on delete cascade,
    version_id  uuid not null references work_versions (id) on delete cascade,
    app_version text not null,
    tries       integer not null,
    tried_at    timestamptz not null,
    taken       boolean not null default false
);
create index theme_photo_tries_version_idx on theme_photo_tries (version_id);

-- +goose Down
drop table theme_photo_tries;
drop table theme_photos;
