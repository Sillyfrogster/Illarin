-- +goose Up
alter table users add column name_style text not null default 'plain';
alter table users add column named_as_supporter boolean not null default true;

create table patreon_accounts (
    id              text primary key,
    user_id         uuid references users (id) on delete set null,
    disconnected_on date
);
create unique index patreon_accounts_connected_idx on patreon_accounts (user_id) where disconnected_on is null;
create index patreon_accounts_user_idx on patreon_accounts (user_id);

create table support_payments (
    id             text primary key,
    patreon_id     text not null references patreon_accounts (id),
    starts_on      date not null,
    months         integer not null check (months between 1 and 12),
    cents          integer not null check (cents > 0),
    refunded_on    date check (refunded_on >= starts_on),
    refunded_cents integer not null default 0 check (refunded_cents between 0 and cents),
    check ((refunded_on is null) = (refunded_cents = 0))
);
create index support_payments_patreon_idx on support_payments (patreon_id);

create table given_support (
    id        uuid primary key default gen_random_uuid(),
    user_id   uuid not null references users (id) on delete cascade,
    starts_on date not null,
    ends_on   date check (ends_on >= starts_on)
);
create index given_support_user_idx on given_support (user_id);

-- came_in is what is left after the fees of Patreon and the card
create view paid_months as
select payment.patreon_id, month.begins, month.ends,
       payment.cents >= 300 * payment.months as counts,
       greatest(0, (payment.cents - payment.refunded_cents) * 0.871 - 30)
           / count(*) over (partition by payment.id) as came_in
  from support_payments payment
 cross join lateral (
       select (payment.starts_on + make_interval(months => n))::date as begins,
              (payment.starts_on + make_interval(months => n + 1))::date as ends
         from generate_series(0, payment.months - 1) n
 ) month
 where payment.refunded_cents < payment.cents
   and (payment.refunded_on is null or month.begins <= payment.refunded_on);

-- +goose StatementBegin
create function support_on(today date)
returns table (user_id uuid, months integer, paid boolean, given boolean)
language sql stable as $$
    with begun as (
        select account.user_id, month.begins,
               account.disconnected_on is null and today < month.ends as paid, false as given
          from paid_months month
          join patreon_accounts account on account.id = month.patreon_id
         where account.user_id is not null and month.counts and month.begins <= today
           and (account.disconnected_on is null or month.begins <= account.disconnected_on)
        union all
        select one.user_id, month.begins, false, one.ends_on is null or today < one.ends_on
          from given_support one
         cross join lateral (
               select (one.starts_on + make_interval(months => n))::date as begins
                 from generate_series(0, (12 * (extract(year from today) - extract(year from one.starts_on))
                                          + extract(month from today) - extract(month from one.starts_on))::integer) n
         ) month
         where month.begins <= today and (one.ends_on is null or month.begins < one.ends_on)
    )
    select begun.user_id, count(distinct date_trunc('month', begun.begins))::integer,
           bool_or(begun.paid), bool_or(begun.given)
      from begun
     group by begun.user_id
$$;
-- +goose StatementEnd

create view supporters as
select held.user_id, held.months, held.paid, held.given, standing.active,
       (case when standing.active then person.name_style end)::text as name_style,
       person.named_as_supporter as named
  from support_on((now() at time zone 'utc')::date) held (user_id, months, paid, given)
  join users person on person.id = held.user_id
 cross join lateral (
       select (held.paid or held.given) and person.closing_since is null
              and not exists (select from active_locks where active_locks.user_id = person.id) as active
 ) standing;

alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'add_admin', 'remove_admin', 'change_alerts', 'erase_work',
    'settle_request', 'refuse_request', 'ask_sender', 'pass_request', 'accept_court_case', 'refuse_court_case',
    'give_support', 'end_support'
));

-- +goose Down
delete from staff_record where action in ('give_support', 'end_support');
alter table staff_record drop constraint staff_record_action_check;
alter table staff_record add constraint staff_record_action_check check (action in (
    'restrict_profile', 'restore_profile', 'take_down', 'restore_work', 'turn_off_two_step',
    'keep_down', 'mark_adult', 'unmark_adult', 'clear', 'pass_on',
    'suspend', 'end_suspension', 'close_account', 'reopen_account',
    'add_moderator', 'remove_moderator', 'add_admin', 'remove_admin', 'change_alerts', 'erase_work',
    'settle_request', 'refuse_request', 'ask_sender', 'pass_request', 'accept_court_case', 'refuse_court_case'
));
drop view supporters;
drop function support_on;
drop view paid_months;
drop table given_support;
drop table support_payments;
drop table patreon_accounts;
alter table users drop column named_as_supporter;
alter table users drop column name_style;
