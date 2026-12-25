-- One video slot, two possible sources: a Drive file id (played in our
-- own player) or a YouTube id (nocookie embed). Pixel dimensions come
-- from the uploaded file (or the portrait/landscape choice for YouTube)
-- so the box can match the video shape instead of forcing 16:9.
alter table public.product_config
  add column if not exists product_youtube_id text not null default ''
    check (product_youtube_id = '' or product_youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  add column if not exists product_video_width int not null default 0
    check (product_video_width between 0 and 7680),
  add column if not exists product_video_height int not null default 0
    check (product_video_height between 0 and 7680);
