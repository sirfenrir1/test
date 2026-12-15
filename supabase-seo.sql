-- The Last Frame — Google (SEO) için ek film bilgileri
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamını yapıştır > Run
-- (Birden fazla kez çalıştırmak güvenlidir; mevcut filmlere dokunmaz.)

alter table public.films add column if not exists original_title   text not null default '';
alter table public.films add column if not exists cast_names       text not null default '';     -- "Ad Soyad, Ad Soyad"
alter table public.films add column if not exists rights_confirmed boolean not null default false; -- yayımlama hakkı onayı

-- Son değişiklik tarihi: site haritasındaki "lastmod" bilgisi buradan gelir
alter table public.films add column if not exists updated_at timestamptz;
update public.films set updated_at = created_at where updated_at is null;
alter table public.films alter column updated_at set default now();

create or replace function public.films_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists films_touch_updated_at on public.films;
create trigger films_touch_updated_at before update on public.films
  for each row execute function public.films_touch_updated_at();

notify pgrst, 'reload schema';
