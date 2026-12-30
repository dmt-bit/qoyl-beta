-- Install kits for Style Match: the DIY kit for each install method, its supplies,
-- time and lifespan, and how well each method fits hair types 1 to 4.
--
-- Run this in the Supabase SQL editor. Safe to run more than once: it never
-- overwrites a row you already edited (prices, wording, fit ratings).
-- To change a row later, edit it in Table Editor. To reseed one, delete it first.
--
-- Everything here is public to read (Style Match reads it from the browser) and
-- writable only from the server or the Supabase dashboard.
--
-- This only creates and fills the data. Style Match does not read these tables
-- until the code that uses them is added and deployed.

create table if not exists install_kits (
  id text primary key,
  name text not null,
  sort_order int not null default 0,
  -- Care categories (catalog_products categories.slug) to show first for this kit.
  care_first text[] not null default '{}',
  avoid_note text,
  -- QR target on the directions card. Fill in once the video exists.
  directions_url text,
  active boolean not null default true
);

create table if not exists install_methods (
  install_type text primary key,           -- matches lib/installTypes.ts
  kit_id text not null references install_kits(id) on delete restrict,
  label text not null,
  -- yes = sold as a kit, advanced = sold with a longer card and a helper note, no = not offered
  offer text not null check (offer in ('yes', 'advanced', 'no')),
  first_time_min_minutes int,
  first_time_max_minutes int,
  practiced_min_minutes int,
  practiced_max_minutes int,
  lasts_min_days int,
  lasts_max_days int,
  lasts_note text,
  upkeep text,
  helper_needed boolean not null default false
);

create table if not exists install_kit_items (
  id uuid primary key default gen_random_uuid(),
  -- null kit_id = included in every kit
  kit_id text references install_kits(id) on delete cascade,
  name text not null,
  kind text not null default 'supply' check (kind in ('supply', 'tool', 'guide')),
  note text,
  -- You set this after working out profit on each item. Null means not priced yet.
  price_usd numeric(8, 2),
  catalog_product_id uuid,
  sort_order int not null default 0,
  active boolean not null default true
);
create unique index if not exists install_kit_items_unique on install_kit_items ((coalesce(kit_id, '_base')), name);

create table if not exists install_hair_fit (
  install_type text not null references install_methods(install_type) on delete cascade,
  hair_type int not null check (hair_type between 1 and 4),
  rating text not null check (rating in ('best', 'works', 'careful', 'not_advised')),
  -- true when the type 4 notes (shorter wear, tangling, tension) apply
  type4_caveat boolean not null default false,
  why text,
  primary key (install_type, hair_type)
);

create table if not exists install_fit_notes (
  key text primary key,
  note text not null,
  sort_order int not null default 0
);

alter table install_kits enable row level security;
alter table install_methods enable row level security;
alter table install_kit_items enable row level security;
alter table install_hair_fit enable row level security;
alter table install_fit_notes enable row level security;

drop policy if exists "install_kits public read" on install_kits;
drop policy if exists "install_methods public read" on install_methods;
drop policy if exists "install_kit_items public read" on install_kit_items;
drop policy if exists "install_hair_fit public read" on install_hair_fit;
drop policy if exists "install_fit_notes public read" on install_fit_notes;
create policy "install_kits public read" on install_kits for select using (true);
create policy "install_methods public read" on install_methods for select using (true);
create policy "install_kit_items public read" on install_kit_items for select using (true);
create policy "install_hair_fit public read" on install_hair_fit for select using (true);
create policy "install_fit_notes public read" on install_fit_notes for select using (true);


-- Kits
insert into install_kits (id, name, sort_order, care_first, avoid_note) values
  ('lace_wig', 'A Lace wig', 1, array['styler', 'oil', 'scalp-treatment']::text[], 'Leave-in, curl cream and gel on the wig; oil on the glue line'),
  ('glueless_wig', 'B Glueless wig', 2, array['scalp-treatment', 'styler']::text[], 'Leave-in, curl cream and gel on the wig'),
  ('sew_in_weave', 'C Sew-in and weave', 3, array['scalp-treatment', 'oil', 'shampoo', 'conditioner']::text[], 'Heavy butters at the tracks; skipping scalp care for 6 to 8 weeks'),
  ('braids_twists', 'D Braids and twists', 4, array['scalp-treatment', 'oil', 'gel']::text[], 'Shampoo, deep conditioner and heavy masks while installed'),
  ('crochet_braiddown', 'E Crochet and braid-down', 5, array['scalp-treatment', 'oil', 'leave-in']::text[], 'Shampoo and deep conditioner while installed'),
  ('tape_ins', 'F Tape-ins', 6, array['heat-protectant', 'styler']::text[], 'Oil and conditioner near the tape; heavy leave-in at the root'),
  ('microlinks', 'G Microlinks', 7, array['heat-protectant', 'styler', 'oil']::text[], 'Oil at the beads; rough brushing at the roots'),
  ('fusion', 'H Fusion', 8, '{}'::text[], 'Not offered'),
  ('clip_pieces', 'I Clip-ins and pieces', 9, array['heat-protectant', 'styler', 'leave-in']::text[], 'Sleeping in them; heat on synthetic hair')
on conflict (id) do nothing;

-- Methods
insert into install_methods (install_type, kit_id, label, offer, first_time_min_minutes, first_time_max_minutes, practiced_min_minutes, practiced_max_minutes, lasts_min_days, lasts_max_days, lasts_note, upkeep, helper_needed) values
  ('glue_tape_wig', 'lace_wig', 'Lace front wig (glue or tape)', 'yes', 90, 180, 45, 90, 7, 42, 'Tape 1 to 2 weeks, glue 3 to 6 weeks', 'Clean lace and scalp at each reapplication; wash wig every 1 to 2 weeks of wear', false),
  ('glueless_wig', 'glueless_wig', 'Glueless wig', 'yes', 20, 40, 5, 15, null, null, 'Daily on and off', 'Wash wig every 10 to 14 wears; wash own hair weekly', false),
  ('headband_wig', 'glueless_wig', 'Headband wig', 'yes', 10, 20, 5, 5, null, null, 'Daily on and off', 'Same as glueless', false),
  ('u_part_wig', 'glueless_wig', 'U-part or v-part wig', 'yes', 45, 90, 20, 45, null, null, 'Daily on and off', 'Same as glueless; leave-out needs blending each wear', false),
  ('custom_wig', 'glueless_wig', 'Custom wig', 'yes', 45, 90, 30, 60, null, null, 'Daily on and off, or glued', 'Same as the cap it is built on', false),
  ('closure_frontal_install', 'sew_in_weave', 'Closure or frontal install (sewn)', 'advanced', 300, 480, 180, 300, 28, 56, '4 to 8 weeks', 'Wash every 1 to 2 weeks, dry fully; take down at 8 weeks', true),
  ('sew_in', 'sew_in_weave', 'Sew-in', 'advanced', 300, 480, 150, 240, 42, 56, '6 to 8 weeks (8 is the ceiling)', 'Wash every 1 to 2 weeks, dry fully', true),
  ('quick_weave', 'sew_in_weave', 'Quick weave', 'yes', 120, 240, 60, 120, 14, 28, '2 to 4 weeks', 'Limited washing; bonding glue on a cap', false),
  ('braids_twists', 'braids_twists', 'Braids or twists with braiding hair', 'yes', 360, 720, 240, 480, 28, 56, '4 to 8 weeks (box 4 to 6, knotless up to 8)', 'Wash every 2 to 3 weeks; scalp oil or mist 2 to 3 times a week', false),
  ('crochet', 'crochet_braiddown', 'Crochet', 'yes', 180, 300, 120, 240, 28, 56, '4 to 8 weeks (curly crochet 3 to 6)', 'Wash every 2 to 3 weeks; moisturize the scalp', false),
  ('no_sew', 'crochet_braiddown', 'No-sew (braid down only)', 'yes', 120, 180, 60, 120, 7, 21, '1 to 3 weeks as a wig base', 'Wash weekly', false),
  ('tape_ins', 'tape_ins', 'Tape-ins', 'yes', 120, 180, 60, 120, 28, 56, '4 to 8 weeks before moving up; hair reusable 2 to 3 installs', 'No oil near the tape; wash 1 to 2 times a week, dry the bonds', true),
  ('microlinks', 'microlinks', 'Micro-links, i-tips or beaded rows', 'advanced', 300, 480, 120, 240, 42, 70, 'Move up every 6 to 10 weeks; hair reusable 6 to 12 months', 'Wash weekly; check beads', true),
  ('fusion_k_tips', 'fusion', 'Fusion or k-tips', 'no', null, null, null, null, null, null, 'Not offered', 'Needs a fusion iron; heat and bond mistakes are hard to fix at home and can damage hair', false),
  ('clip_ins', 'clip_pieces', 'Clip-ins', 'yes', 15, 30, 5, 10, null, null, 'Same day; a set lasts 6 to 12 months (human)', 'Wash set every 10 to 15 wears', false),
  ('halo', 'clip_pieces', 'Halo', 'yes', 10, 15, 5, 5, null, null, 'Same day; lasts 6 to 12 months (human)', 'Same as clip-ins', false),
  ('ponytail_bun', 'clip_pieces', 'Ponytail or bun piece', 'yes', 5, 10, 2, 5, null, null, 'Same day; lasts 3 to 12 months', 'Gentle wash every 10 to 15 wears', false),
  ('topper', 'clip_pieces', 'Topper', 'yes', 15, 20, 5, 10, null, null, 'Daily to a few days; lasts 6 to 18 months', 'Wash every 10 to 15 wears; check clips', false)
on conflict (install_type) do nothing;

-- Kit items (prices are left blank for you to set)
insert into install_kit_items (kit_id, name, kind, note, sort_order) values
  (null, 'Wig cap', 'supply', null, 1),
  (null, 'Edge brush', 'supply', null, 2),
  (null, 'Satin bonnet', 'supply', null, 3),
  (null, 'Rat tail comb', 'tool', null, 4),
  (null, 'Sectioning clips', 'tool', null, 5),
  (null, 'Directions card with QR code to the step video', 'guide', null, 6),
  (null, 'Takedown and upkeep guide', 'guide', null, 7),
  ('lace_wig', 'Wig tape', 'supply', 'Glue is the advanced swap', 1),
  ('lace_wig', 'Adhesive remover', 'supply', null, 2),
  ('lace_wig', 'Lace tint or concealer', 'supply', null, 3),
  ('lace_wig', 'Edge control or melting spray', 'supply', null, 4),
  ('lace_wig', 'Elastic band to set the lace', 'supply', null, 5),
  ('lace_wig', 'Wig stand', 'tool', null, 6),
  ('glueless_wig', 'Wig grip band', 'supply', null, 1),
  ('glueless_wig', 'Adjustable elastic band', 'supply', null, 2),
  ('glueless_wig', 'Edge control', 'supply', null, 3),
  ('glueless_wig', 'Wig stand', 'tool', null, 4),
  ('sew_in_weave', 'Curved weaving needle', 'tool', null, 1),
  ('sew_in_weave', 'Weaving thread', 'supply', null, 2),
  ('sew_in_weave', 'Braiding gel', 'supply', null, 3),
  ('sew_in_weave', 'Rubber bands', 'supply', null, 4),
  ('sew_in_weave', 'Hair net', 'supply', null, 5),
  ('sew_in_weave', 'Scissors', 'tool', null, 6),
  ('sew_in_weave', 'Bonding glue', 'supply', 'Quick weave only', 7),
  ('sew_in_weave', 'Bonding glue remover', 'supply', 'Quick weave only', 8),
  ('braids_twists', 'Rubber bands', 'supply', null, 1),
  ('braids_twists', 'Braiding gel', 'supply', null, 2),
  ('braids_twists', 'Edge control', 'supply', null, 3),
  ('braids_twists', 'Mousse or foam', 'supply', null, 4),
  ('braids_twists', 'Sealing pot for the hot water dip', 'tool', 'The safest way to seal the ends', 5),
  ('braids_twists', 'Scissors', 'tool', null, 6),
  ('braids_twists', 'Scalp oil', 'supply', null, 7),
  ('crochet_braiddown', 'Crochet (latch hook) needle', 'tool', null, 1),
  ('crochet_braiddown', 'Cornrow gel', 'supply', null, 2),
  ('crochet_braiddown', 'Rubber bands', 'supply', null, 3),
  ('crochet_braiddown', 'Hair net', 'supply', null, 4),
  ('crochet_braiddown', 'Scissors', 'tool', null, 5),
  ('crochet_braiddown', 'Scalp oil', 'supply', null, 6),
  ('tape_ins', 'Spare tape tabs', 'supply', null, 1),
  ('tape_ins', 'Tape remover', 'supply', null, 2),
  ('tape_ins', 'Residue-free clarifying shampoo', 'supply', null, 3),
  ('tape_ins', 'Loop brush', 'tool', null, 4),
  ('microlinks', 'Silicone-lined beads and spares', 'supply', null, 1),
  ('microlinks', 'Loop pulling needle', 'tool', null, 2),
  ('microlinks', 'Bead pliers', 'tool', null, 3),
  ('microlinks', 'Bead remover pliers', 'tool', null, 4),
  ('clip_pieces', 'Hair hanger or storage box', 'supply', null, 1),
  ('clip_pieces', 'Teasing brush', 'tool', null, 2),
  ('clip_pieces', 'Spare clips', 'supply', null, 3)
on conflict ((coalesce(kit_id, '_base')), name) do nothing;

-- Fit by hair type
insert into install_hair_fit (install_type, hair_type, rating, type4_caveat, why) values
  ('glue_tape_wig', 1, 'works', false, 'Adhesive at the hairline strains fragile edges on any type. The cap protects the hair; rest the hairline between applications.'),
  ('glue_tape_wig', 2, 'works', false, 'Adhesive at the hairline strains fragile edges on any type. The cap protects the hair; rest the hairline between applications.'),
  ('glue_tape_wig', 3, 'works', false, 'Adhesive at the hairline strains fragile edges on any type. The cap protects the hair; rest the hairline between applications.'),
  ('glue_tape_wig', 4, 'works', true, 'Adhesive at the hairline strains fragile edges on any type. The cap protects the hair; rest the hairline between applications.'),
  ('glueless_wig', 1, 'best', false, 'No adhesive and low tension. The safest choice for fragile edges on any type.'),
  ('glueless_wig', 2, 'best', false, 'No adhesive and low tension. The safest choice for fragile edges on any type.'),
  ('glueless_wig', 3, 'best', false, 'No adhesive and low tension. The safest choice for fragile edges on any type.'),
  ('glueless_wig', 4, 'best', false, 'No adhesive and low tension. The safest choice for fragile edges on any type.'),
  ('headband_wig', 1, 'best', false, 'Same as glueless, with no lace to manage.'),
  ('headband_wig', 2, 'best', false, 'Same as glueless, with no lace to manage.'),
  ('headband_wig', 3, 'best', false, 'Same as glueless, with no lace to manage.'),
  ('headband_wig', 4, 'best', false, 'Same as glueless, with no lace to manage.'),
  ('u_part_wig', 1, 'best', false, 'Blending the leave-out usually needs heat on type 4. Match the unit''s texture to the hair to avoid it.'),
  ('u_part_wig', 2, 'best', false, 'Blending the leave-out usually needs heat on type 4. Match the unit''s texture to the hair to avoid it.'),
  ('u_part_wig', 3, 'works', false, 'Blending the leave-out usually needs heat on type 4. Match the unit''s texture to the hair to avoid it.'),
  ('u_part_wig', 4, 'works', true, 'Blending the leave-out usually needs heat on type 4. Match the unit''s texture to the hair to avoid it.'),
  ('custom_wig', 1, 'best', false, 'Built to the head, so fit and texture are chosen to match.'),
  ('custom_wig', 2, 'best', false, 'Built to the head, so fit and texture are chosen to match.'),
  ('custom_wig', 3, 'best', false, 'Built to the head, so fit and texture are chosen to match.'),
  ('custom_wig', 4, 'best', false, 'Built to the head, so fit and texture are chosen to match.'),
  ('closure_frontal_install', 1, 'careful', false, 'Needs a cornrow base. Fine, straight hair struggles to hold one. Tight bases strain the edges.'),
  ('closure_frontal_install', 2, 'works', false, 'Needs a cornrow base. Fine, straight hair struggles to hold one. Tight bases strain the edges.'),
  ('closure_frontal_install', 3, 'best', false, 'Needs a cornrow base. Fine, straight hair struggles to hold one. Tight bases strain the edges.'),
  ('closure_frontal_install', 4, 'best', true, 'Needs a cornrow base. Fine, straight hair struggles to hold one. Tight bases strain the edges.'),
  ('sew_in', 1, 'careful', false, 'Same cornrow base issue. A long-standing method for textured hair.'),
  ('sew_in', 2, 'works', false, 'Same cornrow base issue. A long-standing method for textured hair.'),
  ('sew_in', 3, 'best', false, 'Same cornrow base issue. A long-standing method for textured hair.'),
  ('sew_in', 4, 'best', true, 'Same cornrow base issue. A long-standing method for textured hair.'),
  ('quick_weave', 1, 'works', false, 'The cap protects the hair, but glue near the hairline can pull on removal. Short wear only.'),
  ('quick_weave', 2, 'works', false, 'The cap protects the hair, but glue near the hairline can pull on removal. Short wear only.'),
  ('quick_weave', 3, 'works', false, 'The cap protects the hair, but glue near the hairline can pull on removal. Short wear only.'),
  ('quick_weave', 4, 'works', true, 'The cap protects the hair, but glue near the hairline can pull on removal. Short wear only.'),
  ('braids_twists', 1, 'not_advised', false, 'Straight and wavy hair slips out of braids and the style is short-lived. Tension at the edges is a risk on fine hair of any type.'),
  ('braids_twists', 2, 'careful', false, 'Straight and wavy hair slips out of braids and the style is short-lived. Tension at the edges is a risk on fine hair of any type.'),
  ('braids_twists', 3, 'best', false, 'Straight and wavy hair slips out of braids and the style is short-lived. Tension at the edges is a risk on fine hair of any type.'),
  ('braids_twists', 4, 'best', true, 'Straight and wavy hair slips out of braids and the style is short-lived. Tension at the edges is a risk on fine hair of any type.'),
  ('crochet', 1, 'not_advised', false, 'The cornrow base does not hold on straight hair, so the style loosens within days.'),
  ('crochet', 2, 'careful', false, 'The cornrow base does not hold on straight hair, so the style loosens within days.'),
  ('crochet', 3, 'best', false, 'The cornrow base does not hold on straight hair, so the style loosens within days.'),
  ('crochet', 4, 'best', true, 'The cornrow base does not hold on straight hair, so the style loosens within days.'),
  ('no_sew', 1, 'not_advised', false, 'Same cornrow base issue as crochet.'),
  ('no_sew', 2, 'careful', false, 'Same cornrow base issue as crochet.'),
  ('no_sew', 3, 'best', false, 'Same cornrow base issue as crochet.'),
  ('no_sew', 4, 'best', true, 'Same cornrow base issue as crochet.'),
  ('tape_ins', 1, 'best', false, 'Tape needs flat, smooth hair at the bond. On coily hair, shrinkage and product build-up shorten wear and tangling at the bond is the main risk.'),
  ('tape_ins', 2, 'best', false, 'Tape needs flat, smooth hair at the bond. On coily hair, shrinkage and product build-up shorten wear and tangling at the bond is the main risk.'),
  ('tape_ins', 3, 'works', false, 'Tape needs flat, smooth hair at the bond. On coily hair, shrinkage and product build-up shorten wear and tangling at the bond is the main risk.'),
  ('tape_ins', 4, 'works', true, 'Tape needs flat, smooth hair at the bond. On coily hair, shrinkage and product build-up shorten wear and tangling at the bond is the main risk.'),
  ('microlinks', 1, 'works', false, 'Beads need strands strong enough to hold them. Silicone-lined beads help on fine hair.'),
  ('microlinks', 2, 'works', false, 'Beads need strands strong enough to hold them. Silicone-lined beads help on fine hair.'),
  ('microlinks', 3, 'works', false, 'Beads need strands strong enough to hold them. Silicone-lined beads help on fine hair.'),
  ('microlinks', 4, 'works', true, 'Beads need strands strong enough to hold them. Silicone-lined beads help on fine hair.'),
  ('clip_ins', 1, 'best', false, 'No bond to the hair. Texture matching matters most on types 3 and 4.'),
  ('clip_ins', 2, 'best', false, 'No bond to the hair. Texture matching matters most on types 3 and 4.'),
  ('clip_ins', 3, 'best', false, 'No bond to the hair. Texture matching matters most on types 3 and 4.'),
  ('clip_ins', 4, 'best', false, 'No bond to the hair. Texture matching matters most on types 3 and 4.'),
  ('halo', 1, 'best', false, 'Easy to wear, but a matching texture is harder to find for types 3 and 4.'),
  ('halo', 2, 'best', false, 'Easy to wear, but a matching texture is harder to find for types 3 and 4.'),
  ('halo', 3, 'works', false, 'Easy to wear, but a matching texture is harder to find for types 3 and 4.'),
  ('halo', 4, 'works', false, 'Easy to wear, but a matching texture is harder to find for types 3 and 4.'),
  ('ponytail_bun', 1, 'works', false, 'Wraps or drawstrings hold best on gripping, textured hair.'),
  ('ponytail_bun', 2, 'works', false, 'Wraps or drawstrings hold best on gripping, textured hair.'),
  ('ponytail_bun', 3, 'best', false, 'Wraps or drawstrings hold best on gripping, textured hair.'),
  ('ponytail_bun', 4, 'best', false, 'Wraps or drawstrings hold best on gripping, textured hair.'),
  ('topper', 1, 'works', false, 'Fits any type if the base size and texture are chosen to match.'),
  ('topper', 2, 'works', false, 'Fits any type if the base size and texture are chosen to match.'),
  ('topper', 3, 'works', false, 'Fits any type if the base size and texture are chosen to match.'),
  ('topper', 4, 'works', false, 'Fits any type if the base size and texture are chosen to match.')
on conflict (install_type, hair_type) do nothing;

-- Type 4 notes
insert into install_fit_notes (key, note, sort_order) values
  ('type4_wear', 'Shorter wear: shrinkage and product build-up shift tape bonds and loosen braided bases, so plan on 1 to 2 weeks less than the usual lifespan.', 1),
  ('type4_tangling', 'Tangling: coily hair tangles where it meets the added hair (roots, tracks, ends). Finger-detangle and use a wide-tooth comb before every wash, moisturize the ends, and keep sections small.', 2),
  ('type4_tension', 'Tension: install loose at the edges. Tight DIY braiding and bases are the most common cause of edge damage.', 3)
on conflict (key) do nothing;
