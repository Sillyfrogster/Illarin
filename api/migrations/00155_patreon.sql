-- +goose Up
alter table patreon_accounts add column standing text not null default 'stopped'
    constraint patreon_accounts_standing_check check (standing in ('paying', 'declined', 'stopped'));

create table patreon_page (
    singleton   boolean primary key default true check (singleton),
    campaign_id text not null,
    tokens      bytea not null,
    expires_at  timestamptz not null,
    read_at     timestamptz
);

-- 7 more days cover a failed card and a renewal that hasn't arrived
-- +goose StatementBegin
create or replace function support_on(today date)
returns table (user_id uuid, months integer, paid boolean, given boolean)
language sql stable as $$
    with begun as (
        select account.user_id, month.begins,
               account.disconnected_on is null
                   and today < month.ends + case account.standing when 'stopped' then 0 else 7 end as paid, false as given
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

-- +goose Down
-- +goose StatementBegin
create or replace function support_on(today date)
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
drop table patreon_page;
alter table patreon_accounts drop column standing;
