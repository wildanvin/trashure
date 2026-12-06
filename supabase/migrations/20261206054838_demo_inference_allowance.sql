alter table private.discovery_buyer_usage
  drop constraint discovery_buyer_usage_requests_check,
  add constraint discovery_buyer_usage_requests_check check (requests between 1 and 60);

alter table private.discovery_daily_usage
  drop constraint discovery_daily_usage_requests_check,
  add constraint discovery_daily_usage_requests_check check (requests between 1 and 300);

create or replace function private.take_discovery_slot()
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
  where usage.window_start < excluded.window_start or usage.requests < 60;
  if not found then
    raise sqlstate 'PT429' using message = 'Hourly inference limit reached';
  end if;

  insert into private.discovery_daily_usage as usage (utc_day, requests)
  values ((now() at time zone 'UTC')::date, 1)
  on conflict (utc_day) do update set requests = usage.requests + 1
  where usage.requests < 300;
  if not found then
    raise sqlstate 'PT429' using message = 'Daily inference limit reached';
  end if;
end;
$$;
