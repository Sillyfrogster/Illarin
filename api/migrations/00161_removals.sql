-- +goose Up

-- erased works and closed accounts, copied outside the backups so that restoring one applies them again
create table removals (
    id            uuid primary key,
    kind          text not null check (kind in ('work', 'account')),
    state         text not null check (state in ('erased', 'closing', 'kept')),
    closing_since timestamptz,
    changed_at    timestamptz not null default clock_timestamp(),
    copied        boolean not null default false,
    constraint removals_closing_check check ((state = 'closing') = (closing_since is not null))
);
create index removals_not_copied_idx on removals (changed_at) where not copied;

-- +goose Down
drop table removals;
