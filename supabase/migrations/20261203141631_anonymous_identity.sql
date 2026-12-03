create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('buyer', 'seller')),
  unique (owner_id, role)
);

alter table public.profiles enable row level security;
alter table public.agents enable row level security;

revoke all on public.profiles, public.agents from public, anon, authenticated;
grant select on public.profiles, public.agents to authenticated;

create policy profiles_select_owner on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create policy agents_select_owner on public.agents
  for select to authenticated using ((select auth.uid()) = owner_id);

-- The Auth insert and identity records succeed or roll back together.
create function private.provision_anonymous_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;

  insert into public.agents (owner_id, role)
  values (new.id, 'buyer'), (new.id, 'seller')
  on conflict (owner_id, role) do nothing;

  return new;
end;
$$;

revoke execute on function private.provision_anonymous_identity() from public, anon, authenticated, service_role;

create trigger trashure_provision_anonymous_identity
  after insert on auth.users
  for each row when (new.is_anonymous is true)
  execute function private.provision_anonymous_identity();

insert into public.profiles (id)
select id from auth.users where is_anonymous is true
on conflict (id) do nothing;

insert into public.agents (owner_id, role)
select profiles.id, roles.role
from public.profiles
cross join (values ('buyer'), ('seller')) as roles (role)
on conflict (owner_id, role) do nothing;
