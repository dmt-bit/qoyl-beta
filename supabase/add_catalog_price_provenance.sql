-- Records where each catalogue price came from and when it was checked, so a
-- price is never just a bare number. price_usd stays the full-size retail
-- price (the same basis as the Qoyl set review videos); size says which size
-- that price is for.
--
-- Run in the Supabase SQL editor. Safe to re-run.

alter table catalog_products add column if not exists price_source text;
alter table catalog_products add column if not exists price_url text;
alter table catalog_products add column if not exists price_checked_at timestamptz;

comment on column catalog_products.price_usd is 'Full-size retail price in USD. Null means unknown, not zero.';
comment on column catalog_products.price_source is 'Retailer the price was read from, e.g. sephora, ulta, target, brand_direct.';
comment on column catalog_products.price_checked_at is 'When price_usd was last checked against price_source.';
