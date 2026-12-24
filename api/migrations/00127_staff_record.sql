-- +goose Up

-- Every staff decision, who made it and why. account_id is the person it was about, also when it was about their work.
create table staff_record (
    id          uuid primary key default gen_random_uuid(),
    actor_id    uuid references users (id) on delete set null,
    action      text not null constraint staff_record_action_check
        check (action in ('restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step')),
    account_id  uuid references users (id) on delete set null,
    work_id     uuid references works (id) on delete set null,
    work_name   text not null default '',
    reason      text not null default '',
    recorded_at timestamptz not null default now()
);
create index staff_record_recorded_at_idx on staff_record (recorded_at desc, id desc);
create index staff_record_account_id_idx on staff_record (account_id);
create index staff_record_work_id_idx on staff_record (work_id);

insert into staff_record (id, actor_id, action, account_id, reason, recorded_at)
select audit.id, audit.actor_id,
       case audit.action when 'restrict' then 'restrict_profile' else 'restore_profile' end,
       subject.id, audit.reason, audit.recorded_at
  from restricted_profile_audits audit
  left join users subject on subject.id = audit.subject_id;

insert into staff_record (actor_id, action, account_id, work_id, work_name, reason, recorded_at)
select taken_down_by, 'take_down', owner.id, work.id, work.name, taken_down_reason, taken_down_at
  from works work
  left join users owner on owner.id = work.owner_id
 where taken_down_at is not null;

drop table restricted_profile_audits;

-- +goose Down
create table restricted_profile_audits (
    id          uuid primary key,
    actor_id    uuid references users (id) on delete set null,
    subject_id  uuid not null,
    action      text not null constraint restricted_profile_audits_action_check check (action in ('restrict', 'restore')),
    reason      text not null default '',
    recorded_at timestamptz not null default now()
);
create index restricted_profile_audits_recorded_at_idx on restricted_profile_audits (recorded_at desc);
insert into restricted_profile_audits (id, actor_id, subject_id, action, reason, recorded_at)
select id, actor_id, account_id, split_part(action, '_', 1), reason, recorded_at
  from staff_record
 where action in ('restrict_profile', 'restore_profile') and account_id is not null;
drop table staff_record;
