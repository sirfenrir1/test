-- =====================================================================
-- The Last Frame — Forum bölümleri, forum rozeti ve yazma yetkisi
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamını yapıştır > Run
-- ÖNCE supabase-uyelik-kategori.sql çalıştırılmış olmalı. Birden fazla kez çalıştırmak güvenlidir.
--
-- Kurallar:
--   • Forumu herkes okuyabilir.
--   • Konu açmak ve yanıt yazmak yalnızca "forumda yazma yetkisi" veren geçerli bir
--     üyeliği (rozeti) olanlara ve yöneticiye açıktır.
--   • Bir bölüm belirli bir rozete ayrılabilir: o bölüme yalnızca o rozeti olanlar yazar.
--   • "Sadece forumda görünür" rozetler yorumlarda ve profilde gösterilmez.
-- =====================================================================


-- 1) ÜYELİK TÜRLERİNE İKİ AYAR
alter table public.membership_types add column if not exists forum_access boolean not null default false;  -- forumda yazabilir
alter table public.membership_types add column if not exists forum_only   boolean not null default false;  -- rozet yalnızca forumda görünür


-- 2) FORUM BÖLÜMLERİ
create table if not exists public.forum_sections (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique check (char_length(name) between 1 and 40),
  description   text not null default '' check (char_length(description) <= 160),
  icon          text not null default '✦' check (char_length(icon) between 1 and 2),
  sort          int  not null default 0,
  write_type_id uuid references public.membership_types(id) on delete set null,  -- boş = forum yetkisi olan herkes
  created_at    timestamptz not null default now()
);

insert into public.forum_sections (name, description, icon, sort) values
  ('Tanışma',         'Kendini tanıt, toplulukla tanış.',                      '☺', 1),
  ('Sohbet',          'Sinema dışı serbest konuşmalar.',                        '☕', 2),
  ('Genel',           'Sinema üzerine genel tartışmalar.',                      '✦', 3),
  ('Film Önerileri',  'İzlediğin ve önerdiğin filmler.',                        '★', 4),
  ('Yönetmenler',     'Yönetmenler, üslupları ve filmografileri.',              '◎', 5),
  ('Bağımsız Sinema', 'Bağımsız yapımlar, festivaller, kısa filmler.',          '◆', 6),
  ('Türk Sineması',   'Yeşilçam''dan bugüne Türk sineması.',                   '☾', 7)
on conflict (name) do nothing;

-- Eski konularda listede olmayan bir kategori varsa onu da bölüm olarak ekle (konular kaybolmasın)
insert into public.forum_sections (name, sort)
select distinct t.category, 100 from public.topics t
where coalesce(t.category, '') <> '' and char_length(t.category) <= 40
on conflict (name) do nothing;

alter table public.forum_sections enable row level security;
drop policy if exists "forum_sections: herkes okur"      on public.forum_sections;
drop policy if exists "forum_sections: yönetici yönetir" on public.forum_sections;
create policy "forum_sections: herkes okur" on public.forum_sections for select using (true);
create policy "forum_sections: yönetici yönetir" on public.forum_sections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());


-- 3) YAZMA YETKİSİ
-- Giriş yapan kişi bu bölüme yazabilir mi?
create or replace function public.can_post_forum(p_section text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1
    from public.forum_sections s
    join public.memberships m on m.user_id = auth.uid()
    join public.membership_types mt on mt.id = m.type_id
    where s.name = p_section
      and mt.forum_access
      and (m.ends_at is null or m.ends_at > now())
      and (s.write_type_id is null or s.write_type_id = m.type_id)
  );
$$;

-- Giriş yapan kişinin yazabildiği bölümler (sitedeki düğmeler bunu kullanır)
create or replace function public.my_forum_sections()
returns setof text language sql stable security definer set search_path = public as $$
  select s.name from public.forum_sections s where public.can_post_forum(s.name);
$$;

revoke all on function public.can_post_forum(text) from public;
revoke all on function public.my_forum_sections()  from public;
grant execute on function public.can_post_forum(text) to anon, authenticated;
grant execute on function public.my_forum_sections()  to anon, authenticated;

-- Konu açma: yalnızca yetkisi olan, var olan bir bölüme
drop policy if exists "topics: üye ekler" on public.topics;
create policy "topics: üye ekler" on public.topics
  for insert to authenticated
  with check (user_id = auth.uid() and pinned = false and locked = false and public.can_post_forum(category));

-- Yanıt yazma: kilitli olmayan konuya, konunun bölümüne yazma yetkisi olan
drop policy if exists "replies: üye ekler" on public.replies;
create policy "replies: üye ekler" on public.replies
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.topics t
      where t.id = topic_id and not t.locked and public.can_post_forum(t.category)
    )
  );


-- 4) BÖLÜM ADINI DEĞİŞTİR / BÖLÜMÜ SİL (konular korunur)
create or replace function public.rename_forum_section(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare old_name text;
begin
  if not public.is_admin() then raise exception 'Bu işlem için yönetici olmalısın.'; end if;
  p_name := trim(p_name);
  if char_length(p_name) not between 1 and 40 then raise exception 'Bölüm adı 1-40 karakter olmalı.'; end if;
  select name into old_name from public.forum_sections where id = p_id;
  if old_name is null then raise exception 'Bölüm bulunamadı.'; end if;
  update public.forum_sections set name = p_name where id = p_id;
  update public.topics set category = p_name where category = old_name;
end $$;

-- Silinen bölümdeki konular p_move_to bölümüne taşınır
create or replace function public.delete_forum_section(p_id uuid, p_move_to uuid)
returns void language plpgsql security definer set search_path = public as $$
declare old_name text; new_name text;
begin
  if not public.is_admin() then raise exception 'Bu işlem için yönetici olmalısın.'; end if;
  select name into old_name from public.forum_sections where id = p_id;
  if old_name is null then return; end if;
  select name into new_name from public.forum_sections where id = p_move_to and id <> p_id;
  if new_name is null then raise exception 'Konuların taşınacağı bölümü seç.'; end if;
  update public.topics set category = new_name where category = old_name;
  delete from public.forum_sections where id = p_id;
end $$;

revoke all on function public.rename_forum_section(uuid, text)  from public, anon;
revoke all on function public.delete_forum_section(uuid, uuid)  from public, anon;
grant execute on function public.rename_forum_section(uuid, text) to authenticated;
grant execute on function public.delete_forum_section(uuid, uuid) to authenticated;

-- Tablo değişikliklerini sitenin hemen görmesi için
notify pgrst, 'reload schema';
