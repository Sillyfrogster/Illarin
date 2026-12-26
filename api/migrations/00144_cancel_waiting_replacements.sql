-- +goose Up
-- the server can't read how these waiting files are stored, so their owners add them again
update upload_operations
   set status = 'cancelled', blob_id = null, replacement_preview = null, updated_at = now()
 where status = 'preview';

-- +goose Down
select 1;
