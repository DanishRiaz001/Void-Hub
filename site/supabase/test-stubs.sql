-- Small stand-ins for the Supabase and VOID HUB objects website.sql relies on.
-- Used only by check.mjs and mock-server.mjs, never on a real database.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create schema storage; grant usage on schema storage to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant select, insert on storage.objects to anon, authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
grant execute on function storage.foldername(text) to anon, authenticated;
revoke all on schema public from public;
create table workspaces (id uuid primary key default gen_random_uuid(), name text);
create table members (workspace_id uuid references workspaces(id), user_id uuid, primary key (workspace_id, user_id));
create table products (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces(id), name text not null,
  category text not null, description text not null default '', fabric text, sizes text[] not null default '{}', minimum_order int,
  sample_price numeric(12,2), currency char(3) not null default 'USD', lead_time_days int, certificate_needed boolean not null default false,
  certificate_path text, photo_paths text[] not null default '{}', is_active boolean not null default true, created_at timestamptz not null default now());
create table price_tiers (product_id uuid references products(id), min_quantity int, unit_price numeric(12,2), primary key (product_id, min_quantity));
create table companies (id uuid primary key default gen_random_uuid(), workspace_id uuid references workspaces(id), name text);
create function is_member(p_workspace uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where workspace_id = p_workspace and user_id = auth.uid()) $$;
grant usage on schema public to authenticated, service_role;
grant execute on function is_member(uuid) to authenticated;
grant select on members to authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
