-- Run as a database administrator. All fixture jobs are rolled back.
begin;

do $$
begin
  if has_table_privilege('anon', 'private.jobs', 'SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated', 'private.jobs', 'SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon', 'private.claim_job(text)', 'EXECUTE')
    or has_function_privilege('anon', 'private.finish_job(uuid,uuid,boolean)', 'EXECUTE')
    or has_function_privilege('authenticated', 'private.claim_job(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'private.finish_job(uuid,uuid,boolean)', 'EXECUTE') then
    raise exception 'Client roles can access the private queue';
  end if;
end;
$$;

set local role service_role;

do $$
declare
  smoke_kind text := 'job-smoke-' || gen_random_uuid();
  original private.jobs;
  recovered private.jobs;
begin
  insert into private.jobs (job_key, kind, max_attempts) values (smoke_kind, smoke_kind, 3);
  insert into private.jobs (job_key, kind) values (smoke_kind, smoke_kind)
  on conflict (job_key) do nothing;

  if (select count(*) from private.jobs where kind = smoke_kind) <> 1 then
    raise exception 'Enqueuing twice created duplicate jobs';
  end if;

  select * into strict original from private.claim_job(smoke_kind);
  if original.attempts <> 1 or exists (select 1 from private.claim_job(smoke_kind)) then
    raise exception 'A ready job was not exclusively leased';
  end if;

  update private.jobs set lease_until = statement_timestamp() - interval '1 second' where id = original.id;
  if private.finish_job(original.id, original.lease_token, true) is not null then
    raise exception 'An expired lease could acknowledge the job';
  end if;

  select * into strict recovered from private.claim_job(smoke_kind);
  if recovered.id <> original.id or recovered.attempts <> 2 or recovered.lease_token = original.lease_token then
    raise exception 'An expired job did not get a new lease';
  end if;
  if private.finish_job(original.id, original.lease_token, true) is not null then
    raise exception 'The old worker could acknowledge the recovered job';
  end if;

  if private.finish_job(recovered.id, recovered.lease_token, false) is distinct from 'queued' then
    raise exception 'The failed job was not scheduled for retry';
  end if;
  if exists (select 1 from private.claim_job(smoke_kind)) then
    raise exception 'The failed job retried before its backoff';
  end if;

  update private.jobs set available_at = statement_timestamp() - interval '1 second' where id = recovered.id;
  select * into strict recovered from private.claim_job(smoke_kind);
  if recovered.attempts <> 3 or private.finish_job(recovered.id, recovered.lease_token, true) is distinct from 'succeeded' then
    raise exception 'The final retry could not be completed';
  end if;
  if private.finish_job(recovered.id, recovered.lease_token, true) is not null
    or exists (select 1 from private.claim_job(smoke_kind)) then
    raise exception 'The completed job was not acknowledged exactly once';
  end if;

  insert into private.jobs (job_key, kind, max_attempts) values (smoke_kind || ':exhausted', smoke_kind, 1);
  select * into strict recovered from private.claim_job(smoke_kind);
  update private.jobs set lease_until = statement_timestamp() - interval '1 second' where id = recovered.id;
  if exists (select 1 from private.claim_job(smoke_kind)) then
    raise exception 'The exhausted job was leased again';
  end if;
  if (select status from private.jobs where id = recovered.id) is distinct from 'dead' then
    raise exception 'The final expired attempt was not retired';
  end if;
end;
$$;

rollback;
select 'Durable job lease checks passed' as result;
