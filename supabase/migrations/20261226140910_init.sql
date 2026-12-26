-- Shopping lists shared by a household. A user belongs to at most one household,
-- and every policy below compares a row's household with the caller's.

create schema if not exists private;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.household_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  email text,
  joined_at timestamptz not null default now()
);
create index on public.household_members (household_id);

-- Only reachable through the functions below.
create table public.household_invites (
  token uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);
create index on public.household_invites (household_id);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create index on public.lists (household_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  quantity text not null default '' check (length(quantity) <= 50),
  checked boolean not null default false,
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.items (list_id, checked);

-- Feeds the autocomplete. Written only by the trigger on items.
create table public.product_history (
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null,
  category text,
  use_count integer not null default 1,
  last_used_at timestamptz not null default now(),
  primary key (household_id, name)
);

-- Security definer so that policies can call it without recursing into RLS.
create function private.my_household_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

create function private.touch_item() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.updated_at := now();
  return new;
end $$;

create trigger touch_item before insert or update on public.items
  for each row execute function private.touch_item();

create function private.record_product() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.name = old.name then
    return null;
  end if;
  insert into public.product_history as h (household_id, name)
  select l.household_id, new.name from public.lists l where l.id = new.list_id
  on conflict (household_id, name)
    do update set use_count = h.use_count + 1, last_used_at = now();
  return null;
end $$;

create trigger record_product after insert or update of name on public.items
  for each row execute function private.record_product();

-- Household membership -------------------------------------------------------

create function public.create_household(household_name text, list_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if private.my_household_id() is not null then raise exception 'already_in_household'; end if;
  insert into public.households (name) values (btrim(household_name)) returning id into new_id;
  insert into public.household_members (user_id, household_id, email)
    select u.id, new_id, u.email from auth.users u where u.id = auth.uid();
  insert into public.lists (household_id, name) values (new_id, btrim(list_name));
  return new_id;
end $$;

create function public.create_invite() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  household uuid := private.my_household_id();
  new_token uuid;
begin
  if household is null then raise exception 'no_household'; end if;
  delete from public.household_invites where expires_at < now();
  insert into public.household_invites (household_id) values (household) returning token into new_token;
  return new_token;
end $$;

create function public.accept_invite(invite_token uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  target uuid;
  current_household uuid := private.my_household_id();
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select household_id into target from public.household_invites
    where token = invite_token and expires_at > now();
  if target is null then raise exception 'invalid_invite'; end if;
  if current_household = target then return target; end if;
  if current_household is not null then raise exception 'already_in_household'; end if;
  insert into public.household_members (user_id, household_id, email)
    select u.id, target, u.email from auth.users u where u.id = auth.uid();
  return target;
end $$;

-- Removes a fellow member, or the caller. The last one out deletes the household.
-- Open invites are revoked, so a removed member cannot rejoin with an old link.
create function public.remove_member(member_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  household uuid := private.my_household_id();
begin
  if household is null then raise exception 'no_household'; end if;
  perform 1 from public.households where id = household for update;
  delete from public.household_members where user_id = member_id and household_id = household;
  delete from public.household_invites where household_id = household;
  delete from public.households h where h.id = household
    and not exists (select 1 from public.household_members m where m.household_id = h.id);
end $$;

-- Access --------------------------------------------------------------------

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.lists enable row level security;
alter table public.items enable row level security;
alter table public.product_history enable row level security;

create policy "members read their household" on public.households
  for select to authenticated using (id = (select private.my_household_id()));

create policy "members read fellow members" on public.household_members
  for select to authenticated using (household_id = (select private.my_household_id()));

create policy "members read product history" on public.product_history
  for select to authenticated using (household_id = (select private.my_household_id()));

create policy "members manage lists" on public.lists
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy "members manage items" on public.items
  for all to authenticated
  using (exists (select 1 from public.lists l
    where l.id = list_id and l.household_id = (select private.my_household_id())))
  with check (exists (select 1 from public.lists l
    where l.id = list_id and l.household_id = (select private.my_household_id())));

revoke all on public.households, public.household_members, public.household_invites,
  public.lists, public.items, public.product_history from anon, authenticated;
grant select on public.households, public.household_members, public.product_history to authenticated;
grant select, insert, update, delete on public.lists, public.items to authenticated;

revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.my_household_id() to authenticated;

revoke execute on function public.create_household(text, text), public.create_invite(),
  public.accept_invite(uuid), public.remove_member(uuid) from public, anon;
grant execute on function public.create_household(text, text), public.create_invite(),
  public.accept_invite(uuid), public.remove_member(uuid) to authenticated;

-- Realtime ------------------------------------------------------------------

alter publication supabase_realtime add table public.lists, public.items, public.household_members;

-- Item images: private bucket, files under <household id>/ --------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', false, 5242880, array['image/jpeg']);

create policy "members read item images" on storage.objects
  for select to authenticated using (bucket_id = 'item-images'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text);
create policy "members add item images" on storage.objects
  for insert to authenticated with check (bucket_id = 'item-images'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text);
create policy "members delete item images" on storage.objects
  for delete to authenticated using (bucket_id = 'item-images'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text);
