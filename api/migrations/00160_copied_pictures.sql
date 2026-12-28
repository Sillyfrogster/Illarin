-- +goose Up
alter table work_media add column copied_from text;

-- +goose Down
alter table work_media drop column copied_from;
