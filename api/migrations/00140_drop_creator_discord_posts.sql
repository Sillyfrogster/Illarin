-- +goose Up
drop table discord_posts;
drop table discord_webhooks;

-- +goose Down
create table discord_webhooks (
    id         uuid primary key default gen_random_uuid(),
    owner_id   uuid unique references users (id) on delete cascade,
    address    bytea not null,
    updated_at timestamptz not null default now()
);

create unique index discord_webhooks_blog on discord_webhooks ((owner_id is null)) where owner_id is null;

create table discord_posts (
    id         uuid primary key default gen_random_uuid(),
    webhook_id uuid not null references discord_webhooks (id) on delete cascade,
    body       jsonb not null,
    tries      integer not null default 0 check (tries >= 0),
    due_at     timestamptz not null default now(),
    sent_at    timestamptz,
    failed_at  timestamptz,
    created_at timestamptz not null default now()
);

create index discord_posts_due on discord_posts (due_at) where sent_at is null and failed_at is null;
