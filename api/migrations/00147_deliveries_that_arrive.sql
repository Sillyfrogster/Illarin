-- +goose Up
alter table sends
    add column version_number integer
        constraint sends_version_number_check check (version_number >= 0),
    add column opened_at timestamptz,
    add column unopened integer not null default 0
        constraint sends_unopened_check check (unopened >= 0),
    add column try_after timestamptz,
    add column app_said text
        constraint sends_app_said_check check (char_length(app_said) between 1 and 200);

update sends
   set expires_at = queued_at + interval '30 days'
 where state in ('queued', 'released');
update sends
   set version_number = coalesce((
       select version.number
         from works as work
         join work_versions as version on version.id = work.published_version_id
        where work.id = sends.work_id), 0)
 where state = 'released';

-- version 0 is a draft that was never published
create table delivered_works (
    connected_app_id uuid not null references connected_apps (id) on delete cascade,
    work_id uuid not null references works (id) on delete cascade,
    version_number integer not null
        constraint delivered_works_version_number_check check (version_number >= 0),
    delivered_at timestamptz not null,
    primary key (connected_app_id, work_id)
);
create index delivered_works_work_id_idx on delivered_works (work_id);

insert into delivered_works (connected_app_id, work_id, version_number, delivered_at)
select distinct on (send.connected_app_id, send.work_id)
       send.connected_app_id, send.work_id,
       coalesce((
           select max(version.number)
             from work_versions as version
            where version.work_id = send.work_id and version.recorded_at <= send.settled_at), 0),
       send.settled_at
  from sends as send
  join connected_apps as app on app.id = send.connected_app_id and app.revoked_at is null
 where send.state = 'delivered'
 order by send.connected_app_id, send.work_id, send.settled_at desc;

-- an app reports a draft it was sent as version 1
create function app_has(app uuid, work uuid) returns integer language sql stable as $$
    select case
               when delivered.version_number is null then entry.version_number
               when entry.reported_at > delivered.delivered_at
                    and entry.version_number <> greatest(delivered.version_number, 1)
                   then entry.version_number
               else delivered.version_number
           end
      from (select app as app_id, work as work_id) as wanted
      left join app_library_entries as entry
        on entry.connected_app_id = wanted.app_id and entry.work_id = wanted.work_id
      left join delivered_works as delivered
        on delivered.connected_app_id = wanted.app_id and delivered.work_id = wanted.work_id
$$;

-- +goose Down
drop function app_has(uuid, uuid);
drop table delivered_works;
alter table sends
    drop column version_number,
    drop column opened_at,
    drop column unopened,
    drop column try_after,
    drop column app_said;
