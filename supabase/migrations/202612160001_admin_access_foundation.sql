-- Phase 1: admin session, login-attempt, lockout, and access-config metadata.
-- The shared administrator access code exists ONLY as the Edge Function secret
-- ADMIN_ACCESS_CODE. This migration stores no code and no code hash.
-- Target: SOMA SMART STAGING (xjouxhpmojxpdjbqmstj).
--
-- Design notes:
--  * Sessions store only SHA-256 token hashes; raw tokens are never stored.
--  * Sessions expire after 8 hours (set by the Edge Function, not a DB default).
--  * Rotation increments admin_access_config.code_version and revokes sessions.
--  * Rate limiting uses transaction-scoped advisory locks per hashed IP.
--  * Existing tables, policies, grants, and public RPCs are NOT modified.
--
-- Note: on the staging project, the tables/config/RLS/grants were applied via this
-- file's first section and the two RPCs via an equivalent db query execution
-- (the migration runner rejected the multi-statement $$ body). Both produce the
-- same final schema, verified in the security review.

-- ---------------------------------------------------------------------------
-- admin_sessions
-- ---------------------------------------------------------------------------
create table if not exists public.admin_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,
  admin_profile_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  code_version integer not null,
  user_agent text,
  ip_hash text,
  constraint admin_sessions_token_hash_uq unique (token_hash),
  constraint admin_sessions_profile_fk foreign key (admin_profile_id)
    references public.profiles (id) on delete restrict
);

create index if not exists admin_sessions_token_hash_idx
  on public.admin_sessions (token_hash);
create index if not exists admin_sessions_expires_idx
  on public.admin_sessions (expires_at);
create index if not exists admin_sessions_profile_idx
  on public.admin_sessions (admin_profile_id);
create index if not exists admin_sessions_code_version_idx
  on public.admin_sessions (code_version);

-- ---------------------------------------------------------------------------
-- admin_login_attempts
-- ---------------------------------------------------------------------------
create table if not exists public.admin_login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  attempted_at timestamptz not null default now(),
  success boolean not null default false
);

create index if not exists admin_login_attempts_ip_time_idx
  on public.admin_login_attempts (ip_hash, attempted_at desc);

-- ---------------------------------------------------------------------------
-- admin_login_lockouts
-- ---------------------------------------------------------------------------
create table if not exists public.admin_login_lockouts (
  ip_hash text primary key,
  locked_until timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists admin_login_lockouts_until_idx
  on public.admin_login_lockouts (locked_until);

-- ---------------------------------------------------------------------------
-- admin_access_config (rotation metadata only; no code/hash)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_access_config (
  id integer primary key default 1 check (id = 1),
  code_version integer not null default 1,
  updated_at timestamptz not null default now()
);

insert into public.admin_access_config (id, code_version, updated_at)
values (1, 1, now())
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- RLS enabled; NO policies for anon/authenticated (service-role only)
-- ---------------------------------------------------------------------------
alter table public.admin_sessions       enable row level security;
alter table public.admin_login_attempts enable row level security;
alter table public.admin_login_lockouts enable row level security;
alter table public.admin_access_config  enable row level security;

-- ---------------------------------------------------------------------------
-- Grants: revoke from public/anon/authenticated; service_role only
-- ---------------------------------------------------------------------------
revoke all on public.admin_sessions       from public, anon, authenticated;
revoke all on public.admin_login_attempts from public, anon, authenticated;
revoke all on public.admin_login_lockouts from public, anon, authenticated;
revoke all on public.admin_access_config  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Rate-limiting RPCs (definitions below)
-- SECURITY DEFINER, empty search_path, schema-qualified refs, input validation.
-- Locked down to service_role only.
-- ---------------------------------------------------------------------------
create or replace function public.admin_login_attempt(p_ip_hash text, p_success boolean)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failures integer;
  v_locked_until timestamptz;
begin
  if p_ip_hash is null or length(p_ip_hash) = 0 then
    raise exception 'invalid ip hash' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('admin_login:' || p_ip_hash)
  );

  select l.locked_until into v_locked_until
  from public.admin_login_lockouts l
  where l.ip_hash = p_ip_hash;

  if v_locked_until is not null then
    if v_locked_until > pg_catalog.now() then
      allowed := false;
      retry_after_seconds := greatest(
        0,
        extract(epoch from (v_locked_until - pg_catalog.now()))::integer
      );
      return next;
      return;
    end if;
    delete from public.admin_login_lockouts where ip_hash = p_ip_hash;
  end if;

  if p_success then
    delete from public.admin_login_attempts
     where ip_hash = p_ip_hash and success = false;
    delete from public.admin_login_lockouts where ip_hash = p_ip_hash;
    insert into public.admin_login_attempts (ip_hash, success) values (p_ip_hash, true);
    allowed := true;
    retry_after_seconds := 0;
    return next;
    return;
  end if;

  insert into public.admin_login_attempts (ip_hash, success) values (p_ip_hash, false);

  select count(*) into v_failures
  from public.admin_login_attempts
  where ip_hash = p_ip_hash
    and success = false
    and attempted_at >= pg_catalog.now() - interval '15 minutes';

  if v_failures >= 5 then
    insert into public.admin_login_lockouts (ip_hash, locked_until)
    values (p_ip_hash, pg_catalog.now() + interval '15 minutes')
    on conflict (ip_hash) do update
      set locked_until = excluded.locked_until,
          created_at = now();

    allowed := false;
    retry_after_seconds := 900;
    return next;
    return;
  end if;

  allowed := true;
  retry_after_seconds := 0;
  return next;
end;
$$;

create or replace function public.admin_login_reset(p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_ip_hash is null or length(p_ip_hash) = 0 then
    raise exception 'invalid ip hash' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('admin_login:' || p_ip_hash)
  );

  delete from public.admin_login_attempts
   where ip_hash = p_ip_hash and success = false;
  delete from public.admin_login_lockouts where ip_hash = p_ip_hash;
end;
$$;

revoke all on function public.admin_login_attempt(text, boolean) from public, anon, authenticated;
revoke all on function public.admin_login_reset(text)            from public, anon, authenticated;

grant execute on function public.admin_login_attempt(text, boolean) to service_role;
grant execute on function public.admin_login_reset(text)            to service_role;
