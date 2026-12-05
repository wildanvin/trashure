create function private.require_paid_listing_payout()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.asking_price_tinybar > 0 and not exists (
    select 1 from private.wallet_links where owner_id = new.owner_id
  ) then
    raise sqlstate 'PT409' using message = 'Verify a payout wallet to publish a paid listing';
  end if;
  return new;
end;
$$;

revoke all on function private.require_paid_listing_payout() from public, anon, authenticated;

create trigger require_paid_listing_payout before insert on public.listings
  for each row execute function private.require_paid_listing_payout();
