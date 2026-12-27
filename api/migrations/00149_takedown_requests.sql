-- +goose Up

-- a request without complete_at waits for its sender to answer what staff asked
create table takedown_requests (
    number       integer primary key generated always as identity (start with 1001),
    about        text not null constraint takedown_requests_about_check check (about in ('picture', 'copyright')),
    what         text not null,
    what_link    text not null,
    for_whom     text not null,
    name         text not null,
    email        text not null,
    address      text not null,
    phone        text not null,
    sent_at      timestamptz not null default now(),
    complete_at  timestamptz default now(),
    asked_by     uuid references users (id) on delete set null,
    asked_at     timestamptz,
    asked_note   text,
    added        text not null default '',
    passed_by    uuid references users (id) on delete set null,
    passed_at    timestamptz,
    passed_note  text,
    settled_by   uuid references users (id) on delete set null,
    settled_at   timestamptz,
    settled_note text,
    withdrawn_at timestamptz,
    changed_at   timestamptz not null default now()
);
create index takedown_requests_email_idx on takedown_requests (lower(email));

-- work_id may name a work that is gone. took_down is false when the work was already down.
create table takedown_places (
    request         integer not null references takedown_requests (number) on delete cascade,
    position        integer not null,
    link            text not null,
    profile         text not null default '',
    work_id         uuid,
    work_name       text not null default '',
    work_type       text not null default '',
    account_id      uuid references users (id) on delete set null,
    state           text not null default 'waiting' constraint takedown_places_state_check
        check (state in ('waiting', 'up', 'down', 'disputed', 'court', 'back', 'final')),
    took_down       boolean not null default false,
    dispute_name    text,
    dispute_address text,
    dispute_phone   text,
    disputed_at     timestamptz,
    back_at         timestamptz,
    court_name      text,
    court_number    text,
    court_at        timestamptz,
    primary key (request, position),
    unique (request, link)
);
create index takedown_places_work_id_idx on takedown_places (work_id);
create index takedown_places_account_id_idx on takedown_places (account_id);
create index takedown_places_back_at_idx on takedown_places (back_at) where state = 'disputed';

-- one claim counts once for each creator, and still counts after its request is deleted
create table upheld_claims (
    account_id uuid not null references users (id) on delete cascade,
    request    integer not null,
    upheld_at  timestamptz not null default now(),
    primary key (account_id, request)
);

create table takedown_emails (
    id      uuid primary key default gen_random_uuid(),
    request integer not null references takedown_requests (number) on delete cascade,
    subject text not null,
    line    text not null,
    action  text not null,
    note    text not null,
    tries   integer not null default 0,
    due_at  timestamptz not null default now()
);
create index takedown_emails_due_at_idx on takedown_emails (due_at);

alter table staff_record add column request integer;
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'change_alerts', 'erase_work',
    'settle_request', 'refuse_request', 'ask_sender', 'pass_request', 'accept_court_case', 'refuse_court_case'
));

-- +goose Down
delete from staff_record where action in (
    'settle_request', 'refuse_request', 'ask_sender', 'pass_request', 'accept_court_case', 'refuse_court_case');
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'change_alerts', 'erase_work'
));
alter table staff_record drop column request;
drop table takedown_emails;
drop table upheld_claims;
drop table takedown_places;
drop table takedown_requests;
