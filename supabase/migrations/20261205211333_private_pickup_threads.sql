create table private.pickup_threads (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid unique references private.funded_requests(id) on delete cascade,
  status text not null default 'awaiting_seller'
    check (status in ('awaiting_seller','proposed','scheduled','change_requested','completed','cancelled')),
  proposed_at timestamptz,
  meeting_place text check (char_length(meeting_place) between 2 and 240),
  version integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  buyer_seen_at timestamptz,
  seller_seen_at timestamptz,
  check (buyer_id <> seller_id)
);
create index pickup_threads_buyer_idx on private.pickup_threads (buyer_id, updated_at desc);
create index pickup_threads_seller_idx on private.pickup_threads (seller_id, updated_at desc);

create table private.pickup_messages (
  id uuid primary key,
  thread_id uuid not null references private.pickup_threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  sent_at timestamptz not null default clock_timestamp()
);
create index pickup_messages_thread_time_idx on private.pickup_messages (thread_id, sent_at desc, id);

alter table private.pickup_threads enable row level security;
alter table private.pickup_messages enable row level security;
revoke all on private.pickup_threads, private.pickup_messages from public, anon, authenticated;

alter table private.reservations add column pickup_thread_id uuid references private.pickup_threads(id) on delete set null;

create function private.sync_free_pickup_thread()
returns trigger language plpgsql set search_path = ''
as $$
declare
  owner uuid;
  thread uuid;
begin
  if new.free_buyer_id is null then
    update private.reservations set pickup_thread_id=null where listing_id=new.listing_id and pickup_thread_id is not null;
    return null;
  end if;
  if tg_op = 'UPDATE' and old.pickup_thread_id is not null and old.free_buyer_id = new.free_buyer_id
     and old.expires_at > clock_timestamp() then
    return null;
  end if;
  if new.expires_at <= clock_timestamp() then return null; end if;
  select owner_id into owner from public.listings where id = new.listing_id;
  insert into private.pickup_threads(listing_id,buyer_id,seller_id)
    values (new.listing_id,new.free_buyer_id,owner)
    returning id into thread;
  update private.reservations set pickup_thread_id=thread where listing_id=new.listing_id;
  return null;
end;
$$;

create trigger sync_free_pickup_thread after insert or update of free_buyer_id, expires_at on private.reservations
  for each row execute function private.sync_free_pickup_thread();

-- The existing free-pickup write remains the entrance for standalone holds and packs.
update private.reservations set expires_at = expires_at
  where free_buyer_id is not null and expires_at > clock_timestamp();

create function private.sync_paid_pickup_thread()
returns trigger language plpgsql set search_path = ''
as $$
begin
  insert into private.pickup_threads(listing_id,buyer_id,seller_id,request_id)
    values (new.listing_id,new.buyer_id,new.seller_id,new.id)
    on conflict (request_id) do nothing;
  return new;
end;
$$;

create trigger sync_paid_pickup_thread after update of status, escrow_hash on private.funded_requests
  for each row when (new.status = 'escrowed' and new.escrow_hash is not null and new.listing_id is not null
    and new.seller_id is not null)
  execute function private.sync_paid_pickup_thread();

insert into private.pickup_threads(listing_id,buyer_id,seller_id,request_id)
  select r.listing_id,r.buyer_id,r.seller_id,r.id from private.funded_requests r join public.listings l on l.id=r.listing_id
  where r.status='escrowed' and r.escrow_hash is not null and r.seller_id is not null and r.collect_by > clock_timestamp()
    and l.status='published'
  on conflict (request_id) do nothing;

create function private.pickup_summary(t private.pickup_threads, viewer uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'listingId', t.listing_id, 'requestId', t.request_id,
    'title', l.title, 'area', l.pickup_area,
    'role', case when t.buyer_id = viewer then 'buyer' else 'seller' end,
    'status', case
      when t.status in ('completed','cancelled') then t.status
      when l.status <> 'published' then 'closed'
      when t.request_id is null and (h.expires_at is null or h.expires_at <= statement_timestamp()) then 'expired'
      when t.request_id is not null and (f.status <> 'escrowed' or f.collect_by is null or f.collect_by <= statement_timestamp()) then 'expired'
      else t.status end,
    'deadline', case when t.request_id is null then h.expires_at else f.collect_by end,
    'proposedAt', t.proposed_at, 'version', t.version,
    'unread', coalesce(case when t.buyer_id = viewer then t.buyer_seen_at else t.seller_seen_at end, '-infinity') < t.updated_at
  )
  from public.listings l
  left join private.reservations h on h.listing_id = l.id and h.pickup_thread_id = t.id
  left join private.funded_requests f on f.id = t.request_id
  where l.id = t.listing_id
$$;

create function private.pickup_inbox(p_side text, p_pack uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  pack as (
    select p.* from private.build_packs p cross join viewer v where p.id=p_pack and p.buyer_id=v.id
  ),
  threads as (
    select t, t.updated_at from private.pickup_threads t cross join viewer v
    where ((p_side='buy' and t.buyer_id=v.id) or (p_side='sell' and t.seller_id=v.id))
      and (p_pack is null or (p_side='buy' and exists (
        select 1 from pack p where
          (t.request_id is not null and exists (select 1 from private.funded_requests r where r.id=t.request_id and r.pack_id=p.id))
          or (t.request_id is null and t.listing_id=any(p.free_listings)
            and (t.created_at >= p.created_at or exists (
              select 1 from private.reservations h where h.listing_id=t.listing_id and h.pickup_thread_id=t.id)))
      )))
    order by t.updated_at desc limit 30
  )
  select jsonb_build_object(
    'threads', coalesce((select jsonb_agg(private.pickup_summary(t, v.id) order by updated_at desc) from threads), '[]'::jsonb),
    'packTotal', (select cardinality(p.free_listings) + (select count(*) from private.funded_requests f where f.pack_id=p.id) from pack p)
  ) from viewer v
$$;

create function private.pickup_thread_action(
  p_id uuid, p_action text, p_text text, p_when timestamptz, p_version integer, p_message uuid
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  t private.pickup_threads%rowtype;
  summary jsonb;
  changed_at timestamptz;
  text_value text := btrim(p_text);
  shown_at timestamptz;
begin
  select * into t from private.pickup_threads where id=p_id and actor in (buyer_id,seller_id);
  if not found then raise sqlstate 'PT404' using message = 'Pickup thread is unavailable'; end if;

  if p_action = 'read' then
    shown_at := clock_timestamp();
  else
    -- Same lock order as reservations. A replacement hold cannot inherit this conversation.
    perform 1 from public.listings where id=t.listing_id for update;
    if t.request_id is null then
      perform 1 from private.reservations where listing_id=t.listing_id and pickup_thread_id=t.id for update;
    end if;
    select * into t from private.pickup_threads where id=p_id and actor in (buyer_id,seller_id) for update;
    summary := private.pickup_summary(t,actor);
    changed_at := clock_timestamp();

    if p_action = 'message' and exists (
      select 1 from private.pickup_messages where id=p_message and thread_id=p_id and sender_id=actor
    ) then
      -- Retry after a lost response can re-read the sent message.
      shown_at := changed_at;
    elsif summary->>'status' in ('expired','closed','completed','cancelled')
      or coalesce((summary->>'deadline')::timestamptz <= changed_at,true) then
      raise sqlstate 'PT409' using message = 'This pickup is closed';
    elsif p_action = 'message' then
      if p_message is null or text_value is null or char_length(text_value) not between 1 and 500 then
        raise sqlstate 'PT400' using message = 'Enter a message up to 500 characters';
      end if;
      if (select count(*) from private.pickup_messages
        where thread_id=p_id and sender_id=actor and sent_at>changed_at-interval '1 minute') >= 8 then
        raise sqlstate 'PT429' using message = 'Wait a moment before sending another message';
      end if;
      insert into private.pickup_messages(id,thread_id,sender_id,body) values(p_message,p_id,actor,text_value);
    elsif p_action = 'propose' then
      if actor <> t.seller_id then raise sqlstate 'PT403' using message = 'The seller proposes the pickup time and place'; end if;
      if p_when is null or p_when <= changed_at or text_value is null or char_length(text_value) not between 2 and 240 then
        raise sqlstate 'PT400' using message = 'Choose a future time and enter a meeting point';
      end if;
      if t.request_id is not null and p_when >= (summary->>'deadline')::timestamptz then
        raise sqlstate 'PT409' using message = 'Choose a time before the paid order’s collection deadline';
      elsif t.request_id is null and p_when > changed_at + interval '7 days' then
        raise sqlstate 'PT400' using message = 'Choose a free pickup time within the next seven days';
      end if;
      update private.pickup_threads set status='proposed', proposed_at=p_when, meeting_place=text_value, version=version+1 where id=p_id;
      if t.request_id is null then
        update private.reservations set expires_at=greatest(expires_at,changed_at+interval '2 hours')
          where listing_id=t.listing_id and pickup_thread_id=t.id;
      end if;
    elsif p_action in ('accept','change') then
      if actor <> t.buyer_id then raise sqlstate 'PT403' using message = 'The buyer responds to a pickup proposal'; end if;
      if p_version is distinct from t.version or t.status <> 'proposed' or t.proposed_at <= changed_at then
        raise sqlstate 'PT409' using message = 'That pickup proposal is no longer current';
      end if;
      update private.pickup_threads set status=case when p_action='accept' then 'scheduled' else 'change_requested' end where id=p_id;
      if p_action='accept' and t.request_id is null then
        update private.reservations set expires_at=t.proposed_at+interval '2 hours'
          where listing_id=t.listing_id and pickup_thread_id=t.id;
      end if;
    elsif p_action = 'collected' and t.request_id is null and actor=t.buyer_id and t.status='scheduled' then
      update public.listings set status='withdrawn' where id=t.listing_id and owner_id=t.seller_id and status='published';
      if not found then raise sqlstate 'PT409' using message = 'The free item is unavailable'; end if;
      update private.pickup_threads set status='completed' where id=p_id;
      delete from private.reservations where listing_id=t.listing_id and pickup_thread_id=t.id;
    elsif p_action = 'cancel' and t.request_id is null then
      update private.pickup_threads set status='cancelled' where id=p_id;
      delete from private.reservations where listing_id=t.listing_id and pickup_thread_id=t.id;
    else
      raise sqlstate 'PT403' using message = 'This pickup action is unavailable';
    end if;

    if shown_at is null then
      update private.pickup_threads set updated_at=changed_at where id=p_id;
      shown_at := changed_at;
    end if;
  end if;

  update private.pickup_threads set
    buyer_seen_at=case when buyer_id=actor then greatest(buyer_seen_at, shown_at) else buyer_seen_at end,
    seller_seen_at=case when seller_id=actor then greatest(seller_seen_at, shown_at) else seller_seen_at end
  where id=p_id returning * into t;

  return private.pickup_summary(t,actor) || jsonb_build_object(
    'meetingPlace',t.meeting_place,
    'messages',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',m.id,'mine',m.sender_id=actor,'text',m.body,'sentAt',m.sent_at
      ) order by m.sent_at,m.id)
      from (select * from private.pickup_messages where thread_id=p_id order by sent_at desc,id desc limit 50) m
    ),'[]'::jsonb)
  );
end;
$$;

create function public.pickup_inbox(p_side text, p_pack uuid default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.pickup_inbox(p_side,p_pack) $$;

create function public.pickup_thread_action(
  p_id uuid, p_action text, p_text text default null, p_when timestamptz default null,
  p_version integer default null, p_message uuid default null
)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.pickup_thread_action(p_id,p_action,p_text,p_when,p_version,p_message) $$;

revoke all on function private.sync_free_pickup_thread(), private.sync_paid_pickup_thread(),
  private.pickup_summary(private.pickup_threads,uuid), private.pickup_inbox(text,uuid), public.pickup_inbox(text,uuid),
  private.pickup_thread_action(uuid,text,text,timestamptz,integer,uuid),
  public.pickup_thread_action(uuid,text,text,timestamptz,integer,uuid) from public, anon, authenticated;
grant execute on function private.pickup_inbox(text,uuid), public.pickup_inbox(text,uuid),
  private.pickup_thread_action(uuid,text,text,timestamptz,integer,uuid),
  public.pickup_thread_action(uuid,text,text,timestamptz,integer,uuid) to authenticated;
