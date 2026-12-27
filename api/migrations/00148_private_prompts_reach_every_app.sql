-- +goose Up
drop trigger private_prompts_need_an_allowed_app_after_prompt_change on work_private_prompts;
drop table private_prompt_apps;
drop function private_prompts_need_an_allowed_app();

-- +goose Down
-- +goose StatementBegin
do $$
begin
    raise exception 'the apps each work allowed are gone; restore a backup to go back';
end;
$$;
-- +goose StatementEnd
