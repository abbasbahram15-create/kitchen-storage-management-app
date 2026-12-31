-- AxialKitchen schema. Tables live in "app", which the API does not expose.
-- Clients can only call the permission-checked functions in "public".
--
-- Companies never mix. Every row carries its company_id, and every link between two such tables
-- includes it, so the database itself refuses a row that points at another company's data.
-- All amounts of a company are Iraqi dinars.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public;

-- Settings the owner controls -------------------------------------------------
create table app.config (
  id boolean primary key default true check (id),
  price_month numeric(10,2) not null default 100,
  price_year numeric(10,2) not null default 1000,
  whatsapp text not null default '',
  phone text not null default '',
  email text not null default '',
  notice text not null default '',
  site text not null default '',            -- the web page people open, on the owner's own website
  build integer not null default 0,         -- the version everyone must use, and
  folder text not null default '',          -- where its files are (see ..._release.sql)
  min_apk integer not null default 1,
  apk_url text not null default ''
);
insert into app.config default values;

create table app.platform_admins (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'AxialKitchen support',
  created_at timestamptz not null default now()
);

-- Companies and people --------------------------------------------------------
create table app.companies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  name text not null check (char_length(name) between 1 and 80),
  expires_at timestamptz not null,
  locked boolean not null default false,
  admin_note text not null default '' check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now()
);

create table app.members (
  id uuid primary key references auth.users (id),
  company_id uuid not null references app.companies (id),
  username text not null check (username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  full_name text not null check (char_length(full_name) between 1 and 60),
  role text not null check (role in ('manager', 'chef', 'storage', 'custom')),
  -- 0 = hidden, 1 = can see, 2 = can add
  p_received smallint not null default 0 check (p_received between 0 and 2),
  p_used smallint not null default 0 check (p_used between 0 and 2),
  p_available smallint not null default 0 check (p_available between 0 and 1),
  p_customers smallint not null default 0 check (p_customers between 0 and 2),
  p_reports smallint not null default 0 check (p_reports between 0 and 1),
  sees_prices boolean not null default false,
  active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, username),
  unique (id, company_id),
  check (p_reports = 0 or sees_prices)
);
create unique index members_one_manager on app.members (company_id) where role = 'manager';

create table app.license_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{16}$'),
  days integer not null check (days between 1 and 3650),
  redeem_by timestamptz not null,
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  redeemed_at timestamptz,
  company_id uuid references app.companies (id)
);
create index license_codes_company on app.license_codes (company_id);

-- Stock -----------------------------------------------------------------------
-- Folds case, spacing and the Arabic spellings people mix up, so one item stays one item.
create function app.name_key(t text) returns text
language sql immutable strict set search_path = '' as $$
  select btrim(regexp_replace(
    translate(
      regexp_replace(lower(normalize(t, NFKC)), '[\u064B-\u065F\u0670\u0640\u200B-\u200F]', '', 'g'),
      'أإآٱىیةک', 'ااااييهك'),
    '\s+', ' ', 'g'))
$$;

create table app.items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  name text not null check (char_length(name) between 1 and 80),
  name_key text not null generated always as (app.name_key(name)) stored check (name_key <> ''),
  unit text not null check (unit in ('kg', 'piece')),
  low_level numeric(12,3) check (low_level >= 0),
  -- Kept in step with receipts and usages by app.settle()
  received_qty numeric(16,3) not null default 0,
  used_qty numeric(16,3) not null default 0,
  avg_cost numeric(24,10) not null default 0 check (avg_cost >= 0),
  full_qty numeric(16,3) not null default 0, -- in stock right after the latest delivery
  created_at timestamptz not null default now(),
  check (used_qty >= 0 and used_qty <= received_qty), -- never less than nothing in stock
  unique (company_id, name_key),
  unique (id, company_id)
);

create table app.receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  item_id uuid not null,
  qty numeric(12,3) not null check (qty > 0),
  total_cost numeric(16,3) not null check (total_cost >= 0),
  received_on date not null,
  note text not null default '' check (char_length(note) <= 200),
  by_id uuid not null,
  by_name text not null,
  rev integer not null default 1, -- goes up with every correction
  created_at timestamptz not null default now(),
  foreign key (item_id, company_id) references app.items (id, company_id)
);
create index receipts_item on app.receipts (item_id, received_on);
create index receipts_company on app.receipts (company_id, received_on desc);

create table app.usages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  item_id uuid not null,
  dish_id uuid not null, -- the same for every item used in one dish entry
  dish text not null check (char_length(dish) between 1 and 120),
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner')),
  qty numeric(12,3) not null check (qty > 0),
  cost numeric(18,4) not null default 0 check (cost >= 0),
  used_on date not null,
  by_id uuid not null,
  by_name text not null,
  rev integer not null default 1, -- goes up with every correction
  created_at timestamptz not null default now(),
  foreign key (item_id, company_id) references app.items (id, company_id)
);
create index usages_item on app.usages (item_id, used_on);
create index usages_company on app.usages (company_id, used_on desc);

-- People fed ------------------------------------------------------------------
create table app.contractors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  name text not null check (char_length(name) between 1 and 80),
  name_key text not null generated always as (app.name_key(name)) stored check (name_key <> ''),
  unique (company_id, name_key),
  unique (id, company_id)
);

create table app.headcounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  served_on date not null,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner')),
  customers integer not null default 0 check (customers between 0 and 1000000),
  employees integer not null default 0 check (employees between 0 and 1000000),
  by_id uuid not null,
  by_name text not null,
  rev integer not null default 1, -- goes up with every correction
  created_at timestamptz not null default now(),
  unique (company_id, served_on, meal),
  unique (id, company_id)
);

create table app.contractor_counts (
  company_id uuid not null references app.companies (id),
  headcount_id uuid not null,
  contractor_id uuid not null,
  workers integer not null check (workers between 1 and 1000000),
  primary key (headcount_id, contractor_id),
  foreign key (headcount_id, company_id) references app.headcounts (id, company_id) on delete cascade,
  foreign key (contractor_id, company_id) references app.contractors (id, company_id)
);
create index contractor_counts_contractor on app.contractor_counts (contractor_id);

-- Saves already done, so pressing Save again after a lost reply does not save twice.
create table app.sent (
  company_id uuid not null references app.companies (id),
  id uuid not null,
  body jsonb not null,
  result uuid,
  at timestamptz not null default now(),
  primary key (company_id, id)
);

-- History and help ------------------------------------------------------------
-- `seq` gives the order and stays in the database: it counts for all companies together, so seeing it
-- would tell one kitchen how busy the others are. The app gets `id`.
create table app.history (
  seq bigint generated always as identity primary key,
  id uuid not null unique default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  at timestamptz not null default now(),
  by_name text not null,
  by_support boolean not null,
  action text not null,
  before jsonb,
  after jsonb
);
create index history_company on app.history (company_id, seq desc);

create table app.help_messages (
  seq bigint generated always as identity primary key,
  id uuid not null unique default gen_random_uuid(),
  company_id uuid not null references app.companies (id),
  member_id uuid not null,
  from_support boolean not null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (member_id, company_id) references app.members (id, company_id)
);
create index help_member on app.help_messages (member_id, seq);
create index help_company on app.help_messages (company_id);

-- Sign-in names are made-up addresses nobody can receive mail at. The sign-in service lets people
-- change their own address, and a real one could be used to get back in after a password reset.
create function app.keep_sign_in_name() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.email like '%.axialkitchen.invalid'
     and (new.email is distinct from old.email or coalesce(new.email_change, '') <> ''
          or coalesce(new.phone, '') <> coalesce(old.phone, '') or coalesce(new.phone_change, '') <> '') then
    raise exception 'A sign-in name cannot be changed';
  end if;
  return new;
end $$;
create trigger keep_sign_in_name before update on auth.users
  for each row execute function app.keep_sign_in_name();

-- Row security on every table with no policies: even a stray grant exposes nothing.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t.tablename);
  end loop;
end $$;
revoke all on all tables in schema app from public, anon, authenticated, service_role;
