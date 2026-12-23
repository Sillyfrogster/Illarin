-- +goose Up

-- An account follows a work only when it asked to, never by installing it
drop trigger record_library_follow on app_library_entries;
drop trigger record_follow on work_follows;
drop function record_follow_change();
drop table counted_follows;
drop view work_followers;

-- A follow or unfollow event is written only when following really changes. The events say nothing about who.
-- +goose StatementBegin
create function record_follow_change() returns trigger language plpgsql as $$
declare
    followed boolean := tg_op = 'UPDATE' and old.state = 'following';
begin
    if new.state = 'following' and not followed then
        insert into events (kind, work_id) values ('follow', new.work_id);
    elsif new.state <> 'following' and followed then
        insert into events (kind, work_id) values ('unfollow', new.work_id);
    end if;
    return null;
end;
$$;
-- +goose StatementEnd

create trigger record_follow after insert or update of state on work_follows
    for each row execute function record_follow_change();

-- +goose Down
drop trigger record_follow on work_follows;
drop function record_follow_change();

create view work_followers as
select follower.account_id, follower.work_id
  from (
      select account_id, work_id from work_follows where state = 'following'
      union
      select app.user_id, entry.work_id
        from app_library_entries entry
        join connected_apps app on app.id = entry.connected_app_id
       where app.revoked_at is null
         and not exists (select from work_follows stopped
                          where stopped.account_id = app.user_id and stopped.work_id = entry.work_id
                            and stopped.state = 'stopped')
  ) follower
  join works work on work.id = follower.work_id
 where work.owner_id is distinct from follower.account_id;

create table counted_follows (
    account_id uuid not null references users (id) on delete cascade,
    work_id    uuid not null references works (id) on delete cascade,
    primary key (work_id, account_id)
);
insert into counted_follows select account_id, work_id from work_followers;

-- +goose StatementBegin
create function record_follow_change() returns trigger language plpgsql as $$
declare
    changed jsonb := to_jsonb(coalesce(new, old));
    work    uuid := changed ->> 'work_id';
    account uuid := coalesce((changed ->> 'account_id')::uuid,
                             (select user_id from connected_apps where id = (changed ->> 'connected_app_id')::uuid));
begin
    if exists (select from work_followers where account_id = account and work_id = work) then
        insert into counted_follows values (account, work) on conflict do nothing;
        if found then
            insert into events (kind, work_id) values ('follow', work);
        end if;
    else
        delete from counted_follows where account_id = account and work_id = work;
        if found then
            insert into events (kind, work_id) values ('unfollow', work);
        end if;
    end if;
    return null;
end;
$$;
-- +goose StatementEnd

create trigger record_follow after insert or update of state on work_follows
    for each row execute function record_follow_change();
create trigger record_library_follow after insert or delete on app_library_entries
    for each row execute function record_follow_change();
