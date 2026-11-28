-- Card HQ accounts project (kfudhwuyxtfkmwcolavs): My Collection v3, the Panoply-style features
-- (collection room, card details, photos and crops, sold cards, stats settings).
-- Apply with the Supabase connector (migration cardhq_collection_room). Safe to re-run.
--  * Named collections become room containers: folder / binder / box / vault / case / showcase / pile,
--    with a spot in the room, a colour, a lock and per-type settings (binder pages, covers…).
--    A card lives in exactly one place (collection_id); null = Unsorted.
--  * Display copies: a stand-in that shows a card in another container without moving it.
--  * Copies get full card details (sport, year, team, maker, parallel, print run, attributes…),
--    a back photo, photo edits / export crop (parameters only: the original photo is always kept),
--    AI suggestions, a "new" flag, for-sale sticker, and sold / traded details.
--  * Collection preferences (sort, card size, fees, currency…) and a daily value history for Stats.
begin;
set local lock_timeout = '5s';

-- ---------- containers ----------
alter table public.cardhq_collections
  add column if not exists kind text not null default 'folder',
  add column if not exists x real,
  add column if not exists y real,
  add column if not exists color text,
  add column if not exists locked boolean not null default false,
  add column if not exists page text not null default 'main',
  add column if not exists settings jsonb not null default '{}';
alter table public.cardhq_collections drop constraint if exists cardhq_collections_room;
alter table public.cardhq_collections add constraint cardhq_collections_room check (
  kind in ('folder', 'binder', 'box', 'vault', 'case', 'showcase', 'pile')
  and coalesce(char_length(color), 0) <= 300 and char_length(page) <= 40
  and jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 20000
  and (x is null or x between -100000 and 100000) and (y is null or y between -100000 and 100000));

-- ---------- copies: details, photos, sold ----------
alter table public.cardhq_collection_items
  add column if not exists sport text,
  add column if not exists year text,
  add column if not exists team text,
  add column if not exists manufacturer text,
  add column if not exists parallel text,
  add column if not exists print_run integer,
  add column if not exists attrs text[] not null default '{}',
  add column if not exists auto_grade text,
  add column if not exists currency text,
  add column if not exists variant text,
  add column if not exists rarity text,
  add column if not exists language text,
  add column if not exists ask_price numeric(12,2),
  add column if not exists ask_currency text,
  add column if not exists sticker text,
  add column if not exists hide_showcase boolean not null default false,
  add column if not exists is_new boolean not null default false,
  add column if not exists ai_suggest jsonb,
  add column if not exists back_url text,
  add column if not exists photo_edit jsonb,
  add column if not exists export_crop jsonb,
  add column if not exists check_crop boolean not null default false,
  add column if not exists sold_at date,
  add column if not exists sold_price numeric(12,2),
  add column if not exists traded boolean not null default false,
  add column if not exists trade_value numeric(12,2),
  add column if not exists pos double precision;

alter table public.cardhq_collection_items drop constraint if exists cardhq_items_status;
alter table public.cardhq_collection_items add constraint cardhq_items_status check (status in ('have', 'trade', 'sale', 'in_transit_in', 'in_transit_out', 'in_transaction', 'sold'));
alter table public.cardhq_collection_items drop constraint if exists cardhq_items_v3;
alter table public.cardhq_collection_items add constraint cardhq_items_v3 check (
  coalesce(char_length(sport), 0) <= 40 and coalesce(char_length(year), 0) <= 12 and coalesce(char_length(team), 0) <= 120
  and coalesce(char_length(manufacturer), 0) <= 80 and coalesce(char_length(parallel), 0) <= 200 and coalesce(char_length(auto_grade), 0) <= 10
  and coalesce(char_length(currency), 0) <= 3 and coalesce(char_length(ask_currency), 0) <= 3 and coalesce(char_length(sticker), 0) <= 12
  and coalesce(char_length(variant), 0) <= 120 and coalesce(char_length(rarity), 0) <= 60 and coalesce(char_length(language), 0) <= 40
  and (print_run is null or print_run between 1 and 1000000) and cardinality(attrs) <= 12
  and (ask_price is null or ask_price between 0 and 99999999) and (sold_price is null or sold_price between 0 and 99999999)
  and (trade_value is null or trade_value between 0 and 99999999)
  and (ai_suggest is null or pg_column_size(ai_suggest) <= 8000) and (photo_edit is null or pg_column_size(photo_edit) <= 20000)
  and (export_crop is null or pg_column_size(export_crop) <= 4000) and coalesce(char_length(back_url), 0) <= 500);
alter table public.cardhq_collection_items drop constraint if exists cardhq_items_back_url;
alter table public.cardhq_collection_items add constraint cardhq_items_back_url check (
  back_url is null
  or back_url like 'https://kfudhwuyxtfkmwcolavs.supabase.co/storage/v1/object/public/cardhq-images/%'
  or back_url ~ ('^https://pub-[0-9a-f]{32}\.r2\.dev/photos/' || user_id::text || '/[0-9a-f]{32}\.jpg$'));
create index if not exists cardhq_items_user_coll on public.cardhq_collection_items (user_id, collection_id);

-- bulk insert / update (imports, uploads): same rules as before, with the new columns
create or replace function public.cardhq_insert_items(rows jsonb)
returns setof public.cardhq_collection_items
language sql volatile security invoker set search_path to 'public' as $$
  insert into public.cardhq_collection_items (user_id, set_slug, set_name, section, card_n, player, collection_id, status, qty, price_paid, value, value_at,
    condition, grader, grade, cert_no, serial_no, autographed, notes, tags, image_url, acquired_on, source, source_item_id, tcdb_sid, tcdb_cid,
    sport, year, team, manufacturer, parallel, print_run, attrs, auto_grade, currency, variant, rarity, language, ask_price, ask_currency, sticker,
    hide_showcase, is_new, ai_suggest, back_url, photo_edit, export_crop, check_crop, sold_at, sold_price, traded, trade_value, pos)
  select auth.uid(), x.set_slug, x.set_name, x.section, x.card_n, x.player, x.collection_id, coalesce(x.status, 'have'), coalesce(x.qty, 1), x.price_paid, x.value, x.value_at,
    x.condition, x.grader, x.grade, x.cert_no, x.serial_no, coalesce(x.autographed, false), x.notes, coalesce(x.tags, '{}'), x.image_url, x.acquired_on, x.source, x.source_item_id, x.tcdb_sid, x.tcdb_cid,
    x.sport, x.year, x.team, x.manufacturer, x.parallel, x.print_run, coalesce(x.attrs, '{}'), x.auto_grade, x.currency, x.variant, x.rarity, x.language, x.ask_price, x.ask_currency, x.sticker,
    coalesce(x.hide_showcase, false), coalesce(x.is_new, false), x.ai_suggest, x.back_url, x.photo_edit, x.export_crop, coalesce(x.check_crop, false), x.sold_at, x.sold_price, coalesce(x.traded, false), x.trade_value, x.pos
  from jsonb_populate_recordset(null::public.cardhq_collection_items, rows) x
  where jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) <= 1000
  on conflict do nothing
  returning *
$$;
revoke execute on function public.cardhq_insert_items(jsonb) from anon, public;
grant execute on function public.cardhq_insert_items(jsonb) to authenticated;

create or replace function public.cardhq_update_items(rows jsonb)
returns integer
language plpgsql volatile security invoker set search_path to 'public' as $$
declare n integer;
begin
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 1000 then raise exception 'Too many rows in one update.' using errcode = 'P0001'; end if;
  update public.cardhq_collection_items t set
    set_slug = x.set_slug, set_name = x.set_name, section = x.section, card_n = x.card_n, player = x.player, collection_id = x.collection_id,
    status = coalesce(x.status, t.status), qty = coalesce(x.qty, t.qty), price_paid = x.price_paid, value = x.value, value_at = x.value_at,
    condition = x.condition, grader = x.grader, grade = x.grade, cert_no = x.cert_no, serial_no = x.serial_no, autographed = coalesce(x.autographed, false),
    notes = x.notes, tags = coalesce(x.tags, '{}'), image_url = x.image_url, acquired_on = x.acquired_on,
    source = x.source, source_item_id = x.source_item_id, tcdb_sid = x.tcdb_sid, tcdb_cid = x.tcdb_cid,
    sport = x.sport, year = x.year, team = x.team, manufacturer = x.manufacturer, parallel = x.parallel, print_run = x.print_run,
    attrs = coalesce(x.attrs, '{}'), auto_grade = x.auto_grade, currency = x.currency, variant = x.variant, rarity = x.rarity, language = x.language,
    ask_price = x.ask_price, ask_currency = x.ask_currency, sticker = x.sticker, hide_showcase = coalesce(x.hide_showcase, false),
    is_new = coalesce(x.is_new, false), ai_suggest = x.ai_suggest, back_url = x.back_url, photo_edit = x.photo_edit, export_crop = x.export_crop,
    check_crop = coalesce(x.check_crop, false), sold_at = x.sold_at, sold_price = x.sold_price, traded = coalesce(x.traded, false),
    trade_value = x.trade_value, pos = x.pos
  from jsonb_populate_recordset(null::public.cardhq_collection_items, rows) x
  where t.id = x.id and t.user_id = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.cardhq_update_items(jsonb) from anon, public;
grant execute on function public.cardhq_update_items(jsonb) to authenticated;

-- ---------- display copies ----------
create table if not exists public.cardhq_display_copies (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id bigint not null references public.cardhq_collection_items(id) on delete cascade,
  collection_id bigint not null references public.cardhq_collections(id) on delete cascade,
  pos double precision,
  created_at timestamptz not null default now(),
  unique (item_id, collection_id)
);
create index if not exists cardhq_display_copies_user on public.cardhq_display_copies (user_id);
create index if not exists cardhq_display_copies_coll on public.cardhq_display_copies (collection_id);
alter table public.cardhq_display_copies enable row level security;
drop policy if exists cardhq_display_copies_all on public.cardhq_display_copies;
create policy cardhq_display_copies_all on public.cardhq_display_copies for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create or replace function public.cardhq_display_copies_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.cardhq_collection_items i where i.id = new.item_id and i.user_id = new.user_id)
     or not exists (select 1 from public.cardhq_collections c where c.id = new.collection_id and c.user_id = new.user_id) then
    raise exception 'That card or container isn''t yours.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.cardhq_display_copies where user_id = new.user_id) >= 20000 then
    raise exception 'Too many display copies.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.cardhq_display_copies_guard() from anon, authenticated, public;
drop trigger if exists cardhq_display_copies_guard on public.cardhq_display_copies;
create trigger cardhq_display_copies_guard before insert or update on public.cardhq_display_copies for each row execute function public.cardhq_display_copies_guard();

-- ---------- preferences ----------
create table if not exists public.cardhq_collection_prefs (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  prefs jsonb not null default '{}' check (jsonb_typeof(prefs) = 'object' and pg_column_size(prefs) <= 50000),
  updated_at timestamptz not null default now()
);
alter table public.cardhq_collection_prefs enable row level security;
drop policy if exists cardhq_collection_prefs_all on public.cardhq_collection_prefs;
create policy cardhq_collection_prefs_all on public.cardhq_collection_prefs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------- value history (one row per collector per day, written by the Stats page) ----------
create table if not exists public.cardhq_value_history (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  value numeric(14,2) not null default 0 check (value between 0 and 1e12),
  paid numeric(14,2) not null default 0 check (paid between 0 and 1e12),
  cards integer not null default 0 check (cards between 0 and 10000000),
  realized numeric(14,2) not null default 0 check (realized between -1e12 and 1e12),
  primary key (user_id, day)
);
alter table public.cardhq_value_history enable row level security;
drop policy if exists cardhq_value_history_all on public.cardhq_value_history;
create policy cardhq_value_history_all on public.cardhq_value_history for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and day between current_date - 1 and current_date + 1);

revoke truncate on public.cardhq_display_copies, public.cardhq_collection_prefs, public.cardhq_value_history from anon, authenticated;
commit;
