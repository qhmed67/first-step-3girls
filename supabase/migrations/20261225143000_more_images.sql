-- Raise the product photo cap from 3 to 10, matching MAX_IMAGES in
-- src/lib/defaultConfig.js. The old check (cardinality(images) <= 3) made
-- every admin save with a 4th photo fail with a check violation.
alter table public.product_config
  drop constraint if exists product_config_images_check;
alter table public.product_config
  add constraint product_config_images_check check (cardinality(images) <= 10);