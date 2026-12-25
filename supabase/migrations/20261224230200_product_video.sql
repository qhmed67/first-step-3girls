-- One optional product video, stored as a Google Drive file id only.
-- The bytes live in Drive; the shop database keeps just the id, and the
-- shape check keeps anything else (URLs, markup) out of the column.
alter table public.product_config
  add column if not exists product_video_id text not null default ''
    check (product_video_id = '' or product_video_id ~ '^[A-Za-z0-9_-]{10,64}$');
