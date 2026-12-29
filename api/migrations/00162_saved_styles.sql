-- +goose Up
create table saved_styles (
    id         uuid primary key,
    user_id    uuid not null references users (id) on delete cascade,
    name       text not null check (char_length(name) between 1 and 40),
    style      jsonb not null check (jsonb_typeof(style) = 'object'),
    for_new    boolean not null default false,
    created_at timestamptz not null default clock_timestamp()
);
create index saved_styles_user_idx on saved_styles (user_id, created_at);
create unique index saved_styles_for_new_idx on saved_styles (user_id) where for_new;

create function style_slots(person uuid) returns integer
language sql stable as $$
    select case when exists (select from supporters where user_id = person and active) then 20 else 3 end
$$;

-- the oldest styles keep their slots when support ends
create view held_styles as
select id, user_id, name, style, for_new, created_at,
       row_number() over (partition by user_id order by created_at, id) > style_slots(user_id) as locked
  from saved_styles;

-- +goose Down
drop view held_styles;
drop function style_slots;
drop table saved_styles;
