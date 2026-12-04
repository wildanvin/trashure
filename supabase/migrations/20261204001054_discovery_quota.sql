-- Inference request limits shared by all marketplace instances.
create table private.discovery_buyer_usage (
  buyer_id uuid primary key references public.profiles (id) on delete cascade,
  window_start timestamptz not null,
  requests integer not null check (requests between 1 and 6)
);

create table private.discovery_daily_usage (
  utc_day date primary key,
  requests integer not null check (requests between 1 and 40)
);

alter table private.discovery_buyer_usage enable row level security;
alter table private.discovery_daily_usage enable row level security;
revoke all on private.discovery_buyer_usage, private.discovery_daily_usage from public, anon, authenticated;

-- The quota is shared between serverless instances. These counters contain no goal text.
create function private.take_discovery_slot()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  current_hour timestamptz := date_trunc('hour', now(), 'UTC');
begin
  if buyer is null or not exists (select 1 from public.profiles where id = buyer) then
    raise exception 'Buyer identity required' using errcode = '42501';
  end if;

  insert into private.discovery_buyer_usage as usage (buyer_id, window_start, requests)
  values (buyer, current_hour, 1)
  on conflict (buyer_id) do update
    set window_start = excluded.window_start,
        requests = case when usage.window_start < excluded.window_start then 1 else usage.requests + 1 end
  where usage.window_start < excluded.window_start or usage.requests < 6;
  if not found then
    raise sqlstate 'PT429' using message = 'Buyer discovery limit reached';
  end if;

  insert into private.discovery_daily_usage as usage (utc_day, requests)
  values ((now() at time zone 'UTC')::date, 1)
  on conflict (utc_day) do update set requests = usage.requests + 1
  where usage.requests < 40;
  if not found then
    raise sqlstate 'PT429' using message = 'Daily discovery limit reached';
  end if;
end;
$$;

create function public.take_discovery_slot()
returns void
language sql
security invoker
set search_path = ''
as $$ select private.take_discovery_slot() $$;

revoke all on function private.take_discovery_slot(), public.take_discovery_slot() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.take_discovery_slot(), public.take_discovery_slot() to authenticated;
