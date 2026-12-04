-- Supabase schema for Gremio Financeiro
-- Run in Supabase SQL Editor

create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  role text default 'ADMIN',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists accounts (
  id text primary key,
  name text not null,
  type text not null,
  initial_balance bigint not null default 0,
  balance bigint not null default 0,
  is_active boolean not null default true,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists categories (
  id text primary key,
  name text not null,
  type text not null,
  description text,
  color text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists members (
  id text primary key,
  rank text not null,
  name text not null,
  ordem int not null default 0,
  phone text,
  status text not null default 'ACTIVE',
  joined_at date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists entries (
  id text primary key,
  date date not null,
  description text not null,
  amount bigint not null,
  payment_method text not null,
  account_id text references accounts(id),
  category_id text references categories(id),
  created_by_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists expenses (
  id text primary key,
  date date not null,
  description text not null,
  amount bigint not null,
  payment_method text not null,
  account_id text references accounts(id),
  category_id text references categories(id),
  created_by_id text,
  beneficiary text,
  receipt_number text,
  fixed_expense_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists transfers (
  id text primary key,
  date date not null,
  amount bigint not null,
  from_account_id text references accounts(id),
  to_account_id text references accounts(id),
  created_by_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists member_payments (
  id text primary key,
  member_id text not null references members(id) on delete cascade,
  date date not null,
  amount bigint not null,
  reference_month text not null,
  recorded_by_id text,
  entry_id text references entries(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(member_id, reference_month)
);

create table if not exists fixed_expenses (
  id text primary key,
  description text not null,
  amount bigint not null,
  day int not null,
  payment_method text not null,
  account_id text references accounts(id),
  category_id text references categories(id),
  beneficiary text,
  is_active boolean not null default true,
  last_generated_month text,
  created_by_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists attachments (
  id text primary key,
  file_name text not null,
  file_path text not null,
  mime_type text not null,
  file_size bigint not null,
  entity_type text not null,
  entity_id text not null,
  uploaded_by_id text,
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id text primary key,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  user_id text,
  old_data jsonb,
  new_data jsonb,
  reason text,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  description text,
  updated_at timestamptz not null default now()
);

-- Public shared app: anyone with the site URL can read and change these records.
alter table profiles enable row level security;
alter table accounts enable row level security;
alter table categories enable row level security;
alter table members enable row level security;
alter table entries enable row level security;
alter table expenses enable row level security;
alter table transfers enable row level security;
alter table member_payments enable row level security;
alter table fixed_expenses enable row level security;
alter table attachments enable row level security;
alter table audit_logs enable row level security;
alter table settings enable row level security;

drop policy if exists "auth all" on profiles;
create policy "auth all" on profiles for all to authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  accounts, categories, members, entries, expenses, transfers,
  member_payments, fixed_expenses, attachments, audit_logs, settings
to anon, authenticated;

drop policy if exists "auth all" on accounts;
drop policy if exists "public shared access" on accounts;
create policy "public shared access" on accounts for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on categories;
drop policy if exists "public shared access" on categories;
create policy "public shared access" on categories for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on members;
drop policy if exists "public shared access" on members;
create policy "public shared access" on members for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on entries;
drop policy if exists "public shared access" on entries;
create policy "public shared access" on entries for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on expenses;
drop policy if exists "public shared access" on expenses;
create policy "public shared access" on expenses for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on transfers;
drop policy if exists "public shared access" on transfers;
create policy "public shared access" on transfers for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on member_payments;
drop policy if exists "public shared access" on member_payments;
create policy "public shared access" on member_payments for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on fixed_expenses;
drop policy if exists "public shared access" on fixed_expenses;
create policy "public shared access" on fixed_expenses for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on attachments;
drop policy if exists "public shared access" on attachments;
create policy "public shared access" on attachments for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on audit_logs;
drop policy if exists "public shared access" on audit_logs;
create policy "public shared access" on audit_logs for all to anon, authenticated using (true) with check (true);

drop policy if exists "auth all" on settings;
drop policy if exists "public shared access" on settings;
create policy "public shared access" on settings for all to anon, authenticated using (true) with check (true);

-- Realtime publication
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'accounts', 'categories', 'members', 'entries', 'expenses',
    'transfers', 'member_payments', 'fixed_expenses', 'attachments',
    'audit_logs', 'settings'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;
