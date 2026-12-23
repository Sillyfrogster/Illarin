-- +goose Up

-- What signed-in people tell staff about a profile. Only staff may read who sent one and what they wrote.
create table reports (
    id          uuid primary key default gen_random_uuid(),
    profile_id  uuid not null references users (id) on delete cascade,
    reporter_id uuid references users (id) on delete set null,
    reason      text not null check (reason in ('minors', 'person', 'harassment', 'stolen', 'impersonation', 'spam', 'other')),
    note        text not null default '' check (char_length(note) <= 1000),
    created_at  timestamptz not null default now()
);
create index reports_profile_id_idx on reports (profile_id);
create index reports_reporter_id_idx on reports (reporter_id, created_at);

-- +goose Down
drop table reports;
