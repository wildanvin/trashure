alter table public.listings
  add column dimensions text,
  add column dimensions_estimated boolean not null default false,
  add constraint listing_dimensions_valid check (
    (dimensions is null and not dimensions_estimated)
    or (dimensions is not null and char_length(btrim(dimensions)) between 1 and 80)
  );

grant select (dimensions, dimensions_estimated) on public.listings to anon, authenticated;
grant insert (dimensions, dimensions_estimated) on public.listings to authenticated;

create function public.publish_listing_with_dimensions(
  listing_id uuid, listing_title text, listing_description text, listing_condition text,
  listing_pickup_area text, listing_price bigint, listing_lore text, listing_photo_count integer,
  seller_minimum bigint, seller_instructions text, listing_dimensions text, listing_dimensions_estimated boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  submitting_owner uuid := (select auth.uid());
begin
  if submitting_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if seller_minimum > listing_price or listing_photo_count is null or listing_photo_count not between 0 and 4 then
    raise exception 'Invalid seller minimum or photo count' using errcode = '23514';
  end if;
  if (select count(*) from storage.objects
      where bucket_id = 'listing-photos' and owner_id = submitting_owner::text
        and name in (select listing_id::text || case when photo_number = 1 then '' else '-' || photo_number::text end || '.webp'
          from generate_series(1, listing_photo_count) as images(photo_number))) <> listing_photo_count then
    raise exception 'A listing photo is unavailable' using errcode = '42501';
  end if;

  insert into public.listings (
    id, owner_id, title, description, condition, pickup_area, asking_price_tinybar, lore,
    has_photo, extra_photo_count, dimensions, dimensions_estimated
  )
  values (
    listing_id, submitting_owner, listing_title, listing_description, listing_condition, listing_pickup_area,
    listing_price, listing_lore, listing_photo_count > 0, greatest(0, listing_photo_count - 1),
    nullif(btrim(listing_dimensions), ''), coalesce(listing_dimensions_estimated, false)
  )
  on conflict (id) do nothing;

  if found then
    insert into public.listing_seller_details (listing_id, owner_id, minimum_price_tinybar, instructions)
    values (listing_id, submitting_owner, seller_minimum, seller_instructions);
  elsif not exists (
    select 1 from public.listing_seller_details as details
    where details.listing_id = publish_listing_with_dimensions.listing_id and details.owner_id = submitting_owner
  ) then
    raise exception 'Listing already exists' using errcode = '23505';
  end if;

  return listing_id;
end;
$$;

revoke all on function public.publish_listing_with_dimensions(uuid, text, text, text, text, bigint, text, integer, bigint, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.publish_listing_with_dimensions(uuid, text, text, text, text, bigint, text, integer, bigint, text, text, boolean)
  to authenticated;

create or replace function public.publish_listing_with_gallery(
  listing_id uuid, listing_title text, listing_description text, listing_condition text,
  listing_pickup_area text, listing_price bigint, listing_lore text, listing_photo_count integer,
  seller_minimum bigint, seller_instructions text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.publish_listing_with_dimensions(listing_id, listing_title, listing_description, listing_condition,
    listing_pickup_area, listing_price, listing_lore, listing_photo_count, seller_minimum, seller_instructions,
    null, false)
$$;
