-- +goose Up
-- a waiting replacement is stored in a layout the server no longer reads, so its owner uploads it again
update upload_operations
   set status = 'cancelled', blob_id = null, replacement_preview = null, updated_at = now()
 where status = 'preview';

-- +goose Down
select 1;
