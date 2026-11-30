-- =====================================================================
-- The Last Frame — Kategoriler, hediye üyelikler, rozetler ve profil fotoğrafı
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamını yapıştır > Run
-- (supabase-kurulum.sql daha önce çalıştırılmış olmalı; birden fazla kez çalıştırmak güvenlidir.)
-- =====================================================================


-- =====================================================================
-- 1) KATEGORİLER
-- =====================================================================

create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(name) between 1 and 40),
  color      text not null default '#8a5c45' check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);

-- Mevcut dört kategori
insert into public.categories (name, color, sort) values
  ('Sanat Sineması',   '#8a5c45', 1),
  ('Dünya Klasikleri', '#666b7a', 2),
  ('Türk Sineması',    '#8b6c40', 3),
  ('Bağımsız',         '#536456', 4)
on conflict (name) do nothing;

-- Bir film birden fazla kategoride olabilir. "category" sütunu ana kategori olarak kalır (ilk kategori).
alter table public.films add column if not exists categories text[] not null default '{}';
update public.films set categories = array[category]
  where cardinality(categories) = 0 and coalesce(category, '') <> '';

alter table public.categories enable row level security;
drop policy if exists "categories: herkes okur"      on public.categories;
drop policy if exists "categories: yönetici yönetir" on public.categories;
create policy "categories: herkes okur" on public.categories for select using (true);
create policy "categories: yönetici yönetir" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Kategori adını değiştir: filmlerdeki tüm kullanımları da günceller
create or replace function public.rename_category(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare old_name text;
begin
  if not public.is_admin() then raise exception 'Bu işlem için yönetici olmalısın.'; end if;
  p_name := trim(p_name);
  if char_length(p_name) not between 1 and 40 then raise exception 'Kategori adı 1-40 karakter olmalı.'; end if;
  select name into old_name from public.categories where id = p_id;
  if old_name is null then raise exception 'Kategori bulunamadı.'; end if;
  update public.categories set name = p_name where id = p_id;
  update public.films
     set categories = array_replace(categories, old_name, p_name),
         category   = case when category = old_name then p_name else category end
   where old_name = any(categories) or category = old_name;
end $$;

-- Kategoriyi sil: filmlerden de çıkarır (ana kategorisi silinen filme sıradaki kategorisi geçer)
create or replace function public.delete_category(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare old_name text;
begin
  if not public.is_admin() then raise exception 'Bu işlem için yönetici olmalısın.'; end if;
  select name into old_name from public.categories where id = p_id;
  if old_name is null then return; end if;
  update public.films
     set categories = array_remove(categories, old_name)
   where old_name = any(categories);
  update public.films
     set category = coalesce(categories[1], '')
   where category = old_name;
  delete from public.categories where id = p_id;
end $$;

revoke all on function public.rename_category(uuid, text) from public, anon;
revoke all on function public.delete_category(uuid)       from public, anon;
grant execute on function public.rename_category(uuid, text) to authenticated;
grant execute on function public.delete_category(uuid)       to authenticated;


-- =====================================================================
-- 2) ÜYELİK TÜRLERİ, HEDİYE KODLARI VE ÜYELİKLER (ROZETLER)
-- =====================================================================

-- Senin oluşturduğun üyelik türleri (ör. "Altın Üye"). Her türün bir rozeti olur.
create table if not exists public.membership_types (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique check (char_length(name) between 2 and 30),
  color         text not null default '#c5a46a' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon          text not null default '★' check (char_length(icon) between 1 and 2),
  duration_days int  check (duration_days is null or duration_days between 1 and 3650),  -- boş = süresiz
  created_at    timestamptz not null default now()
);

-- Hediye kodları: yalnızca yönetici görür ve oluşturur
create table if not exists public.gift_codes (
  code        text primary key check (code ~ '^TLF-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  type_id     uuid not null references public.membership_types(id) on delete cascade,
  note        text not null default '' check (char_length(note) <= 80),
  expires_at  timestamptz,                         -- kodun son kullanma tarihi (boş = süresiz)
  redeemed_by uuid references public.profiles(id) on delete set null,
  redeemed_at timestamptz,
  revoked     boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Kullanılmış kodlarla açılan üyelikler (rozetler herkese görünür)
create table if not exists public.memberships (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  type_id    uuid not null references public.membership_types(id) on delete cascade,
  code       text,
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz,                          -- boş = süresiz
  created_at timestamptz not null default now()
);
create index if not exists memberships_user_idx on public.memberships (user_id);

alter table public.membership_types enable row level security;
alter table public.gift_codes       enable row level security;
alter table public.memberships      enable row level security;

drop policy if exists "membership_types: herkes okur"      on public.membership_types;
drop policy if exists "membership_types: yönetici yönetir" on public.membership_types;
create policy "membership_types: herkes okur" on public.membership_types for select using (true);
create policy "membership_types: yönetici yönetir" on public.membership_types
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "gift_codes: yönetici yönetir" on public.gift_codes;
create policy "gift_codes: yönetici yönetir" on public.gift_codes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "memberships: herkes okur"    on public.memberships;
drop policy if exists "memberships: yönetici siler" on public.memberships;
create policy "memberships: herkes okur" on public.memberships for select using (true);
create policy "memberships: yönetici siler" on public.memberships
  for delete to authenticated using (public.is_admin());
-- Üyelik eklemek yalnızca aşağıdaki redeem_gift fonksiyonuyla olur (doğrudan ekleme izni yok).

-- Hediye kodunu kullan: kodu doğrular, tek kullanımlık olarak işaretler ve üyeliği giriş yapan kişiye bağlar
create or replace function public.redeem_gift(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g   public.gift_codes%rowtype;
  t   public.membership_types%rowtype;
  ends timestamptz;
begin
  if uid is null then raise exception 'Hediye kodunu kullanmak için giriş yapmalısın.'; end if;
  p_code := upper(trim(p_code));

  select * into g from public.gift_codes where code = p_code for update;
  if not found or g.revoked then raise exception 'Bu hediye kodu geçersiz.'; end if;
  if g.redeemed_by is not null or g.redeemed_at is not null then raise exception 'Bu hediye kodu daha önce kullanılmış.'; end if;
  if g.expires_at is not null and g.expires_at < now() then raise exception 'Bu hediye kodunun süresi dolmuş.'; end if;

  select * into t from public.membership_types where id = g.type_id;
  ends := case when t.duration_days is null then null else now() + make_interval(days => t.duration_days) end;

  insert into public.memberships (user_id, type_id, code, ends_at) values (uid, t.id, g.code, ends);
  update public.gift_codes set redeemed_by = uid, redeemed_at = now() where code = g.code;

  return json_build_object('name', t.name, 'color', t.color, 'icon', t.icon, 'ends_at', ends);
end $$;

revoke all on function public.redeem_gift(text) from public, anon;
grant execute on function public.redeem_gift(text) to authenticated;


-- =====================================================================
-- 3) PROFİL FOTOĞRAFI
-- =====================================================================

-- Fotoğrafın depodaki yolu: "<kullanıcı-id>/avatar-<zaman>.jpg" (başkasının klasörüne yazılamaz)
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles drop constraint if exists profiles_avatar_path_check;
alter table public.profiles add constraint profiles_avatar_path_check
  check (avatar_path is null or avatar_path ~ ('^' || id::text || '/avatar-[0-9]{10,16}\.jpg$'));

-- Üyeler kendi profillerinde yalnızca bu alanları değiştirebilir
revoke update on public.profiles from anon, authenticated;
grant  update (bio, color, avatar_path) on public.profiles to authenticated;

-- Fotoğraf deposu: herkese açık okuma, en fazla 512 KB, yalnızca JPEG/PNG/WEBP
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 524288, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Herkes yalnızca kendi klasörüne (<kullanıcı-id>/...) yükleyebilir, değiştirebilir, silebilir
drop policy if exists "avatars: kendi klasörüne yükler"  on storage.objects;
drop policy if exists "avatars: kendi dosyasını günceller" on storage.objects;
drop policy if exists "avatars: kendi dosyasını siler"   on storage.objects;
drop policy if exists "avatars: yönetici siler"           on storage.objects;

create policy "avatars: kendi klasörüne yükler" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars: kendi dosyasını günceller" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars: kendi dosyasını siler" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Yönetici uygunsuz bir fotoğrafı kaldırabilir
create policy "avatars: yönetici siler" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and public.is_admin());

create or replace function public.admin_clear_avatar(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Bu işlem için yönetici olmalısın.'; end if;
  update public.profiles set avatar_path = null where id = p_user;
end $$;
revoke all on function public.admin_clear_avatar(uuid) from public, anon;
grant execute on function public.admin_clear_avatar(uuid) to authenticated;

-- Tablo değişikliklerini sitenin hemen görmesi için
notify pgrst, 'reload schema';
