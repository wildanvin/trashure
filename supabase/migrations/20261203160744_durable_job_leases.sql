create table private.jobs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null unique check (job_key <> ''),
  kind text not null check (kind <> ''),
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts > 0),
  available_at timestamptz not null default statement_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  check (attempts between 0 and max_attempts),
  check (status <> 'queued' or attempts < max_attempts),
  check (
    (status = 'running' and attempts > 0 and lease_token is not null and lease_until is not null)
    or (status <> 'running' and lease_token is null and lease_until is null)
  )
);

create index jobs_ready on private.jobs (kind, coalesce(lease_until, available_at), id)
where status in ('queued', 'running');

alter table private.jobs enable row level security;
revoke all on private.jobs from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update on private.jobs to service_role;

-- Claims and expired-lease recovery share the same bounded operation.
create function private.claim_job(job_kind text)
returns setof private.jobs
language sql
strict
set search_path = ''
as $$
  with exhausted as (
    select id
    from private.jobs
    where kind = job_kind and status = 'running' and attempts = max_attempts
      and lease_until <= statement_timestamp()
    order by lease_until, id
    limit 10
    for update skip locked
  ), retired as (
    update private.jobs
    set status = 'dead', lease_token = null, lease_until = null
    where id in (select id from exhausted)
  ), candidate as (
    select id
    from private.jobs
    where kind = job_kind and status in ('queued', 'running') and attempts < max_attempts
      and coalesce(lease_until, available_at) <= statement_timestamp()
    order by coalesce(lease_until, available_at), id
    limit 1
    for update skip locked
  )
  update private.jobs
  set status = 'running', attempts = attempts + 1,
    lease_token = gen_random_uuid(), lease_until = statement_timestamp() + interval '1 minute'
  where id in (select id from candidate)
  returning *;
$$;

-- Only the current lease holder can acknowledge a job or schedule its retry.
create function private.finish_job(job_id uuid, token uuid, succeeded boolean)
returns text
language sql
strict
set search_path = ''
as $$
  update private.jobs
  set status = case when succeeded then 'succeeded' when attempts < max_attempts then 'queued' else 'dead' end,
    available_at = case
      when not succeeded and attempts < max_attempts then
        statement_timestamp() + make_interval(secs => least(300, 5 * power(2, least(attempts - 1, 6))))
      else available_at
    end,
    lease_token = null, lease_until = null
  where id = job_id and status = 'running' and lease_token = token and lease_until > statement_timestamp()
  returning status;
$$;

revoke execute on function private.claim_job(text), private.finish_job(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function private.claim_job(text), private.finish_job(uuid, uuid, boolean) to service_role;
