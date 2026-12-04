-- Marketplace listing data and access policies.
create table public.listings (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null check (char_length(btrim(description)) between 1 and 1200),
  condition text not null check (condition in ('like_new', 'good', 'fair', 'for_parts')),
  pickup_area text not null check (char_length(btrim(pickup_area)) between 1 and 100),
  asking_price_tinybar bigint not null check (asking_price_tinybar between 0 and 9007199254740991),
  lore text check (char_length(lore) <= 600),
  has_photo boolean not null default false,
  photo_path text generated always as (case when has_photo then id::text || '.webp' end) stored unique,
  status text not null default 'published' check (status in ('published', 'withdrawn')),
  published_at timestamptz not null default now(),
  search_document tsvector generated always as (
    to_tsvector('simple'::regconfig, title || ' ' || description || ' ' || pickup_area)
  ) stored,
  unique (id, owner_id)
);

create table public.listing_seller_details (
  listing_id uuid primary key,
  owner_id uuid not null,
  minimum_price_tinybar bigint check (minimum_price_tinybar between 0 and 9007199254740991),
  instructions text check (char_length(instructions) <= 600),
  foreign key (listing_id, owner_id) references public.listings (id, owner_id) on delete cascade
);

create index listings_owner_idx on public.listings (owner_id);
create index listings_published_at_idx on public.listings (published_at desc) where status = 'published';
create index listings_search_idx on public.listings using gin (search_document) where status = 'published';

alter table public.listings enable row level security;
alter table public.listing_seller_details enable row level security;
revoke all on public.listings, public.listing_seller_details from public, anon, authenticated;
grant select (id, title, description, condition, pickup_area, asking_price_tinybar, lore, photo_path,
              status, published_at, search_document) on public.listings to anon, authenticated;
grant insert (id, owner_id, title, description, condition, pickup_area, asking_price_tinybar, lore, has_photo)
  on public.listings to authenticated;
grant select, insert on public.listing_seller_details to authenticated;

create policy listings_read_published on public.listings for select to anon, authenticated
  using (status = 'published');
create policy listings_insert_own on public.listings for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy listing_details_read_own on public.listing_seller_details for select to authenticated
  using (owner_id = (select auth.uid()));
create policy listing_details_insert_own on public.listing_seller_details for insert to authenticated
  with check (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', false, 3145728, array['image/webp']);

create policy marketplace_photos_read_published on storage.objects for select to anon, authenticated
  using (bucket_id = 'listing-photos' and exists (
    select 1 from public.listings where photo_path = storage.objects.name and status = 'published'
  ));
create policy marketplace_photos_read_own on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text));
create policy marketplace_photos_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
    and not exists (select 1 from public.listings where photo_path = storage.objects.name and status = 'published')
  );
create policy marketplace_photos_update_unpublished on storage.objects for update to authenticated
  using (
    bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
    and not exists (select 1 from public.listings where photo_path = storage.objects.name and status = 'published')
  )
  with check (
    bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
    and not exists (select 1 from public.listings where photo_path = storage.objects.name and status = 'published')
  );
create policy marketplace_photos_delete_unpublished on storage.objects for delete to authenticated
  using (
    bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
    and not exists (select 1 from public.listings where photo_path = storage.objects.name and status = 'published')
  );

create function public.publish_listing(
  listing_id uuid, listing_title text, listing_description text, listing_condition text,
  listing_pickup_area text, listing_price bigint, listing_lore text, listing_has_photo boolean,
  seller_minimum bigint, seller_instructions text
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
  if seller_minimum > listing_price then
    raise exception 'Minimum exceeds asking price' using errcode = '23514';
  end if;
  if listing_has_photo and not exists (
    select 1 from storage.objects
    where bucket_id = 'listing-photos' and name = listing_id::text || '.webp' and owner_id = submitting_owner::text
  ) then
    raise exception 'Photo is unavailable' using errcode = '42501';
  end if;

  insert into public.listings (id, owner_id, title, description, condition, pickup_area, asking_price_tinybar, lore, has_photo)
  values (listing_id, submitting_owner, listing_title, listing_description, listing_condition,
          listing_pickup_area, listing_price, listing_lore, listing_has_photo)
  on conflict (id) do nothing;

  if found then
    insert into public.listing_seller_details (listing_id, owner_id, minimum_price_tinybar, instructions)
    values (listing_id, submitting_owner, seller_minimum, seller_instructions);
  elsif not exists (
    select 1 from public.listing_seller_details as details
    where details.listing_id = publish_listing.listing_id and details.owner_id = submitting_owner
  ) then
    raise exception 'Listing already exists' using errcode = '23505';
  end if;

  return listing_id;
end;
$$;

revoke all on function public.publish_listing(uuid, text, text, text, text, bigint, text, boolean, bigint, text)
  from public, anon, authenticated;
grant execute on function public.publish_listing(uuid, text, text, text, text, bigint, text, boolean, bigint, text)
  to authenticated;
