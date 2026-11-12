-- Arena Maljj — base do segundo sistema (mesmo dono e mesmo CNPJ do Espaço Maljj).
-- Um banco só: as tabelas da Arena começam com arena_ e só a equipe com acesso à Arena as vê.

-- ─── Acesso por sistema ──────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists systems text[] not null default array['espaco']::text[];
alter table public.profiles drop constraint if exists profiles_systems_check;
alter table public.profiles add constraint profiles_systems_check
  check (systems <@ array['espaco','arena']::text[] and cardinality(systems) > 0);
comment on column public.profiles.systems is 'Sistemas que a pessoa usa: espaco (festas) e/ou arena (quadra).';

-- A equipe atual é do dono dos dois negócios: passa a ver os dois.
update public.profiles set systems = array['espaco','arena'] where not ('arena' = any(systems));

create or replace function public.has_system(p_system text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p_system = any(p.systems));
$$;
revoke all on function public.has_system(text) from public, anon;
grant execute on function public.has_system(text) to authenticated;

-- ─── Configurações da Arena (uma linha) ──────────────────────────────────────
create table if not exists public.arena_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'Arena Maljj',
  -- Horário de funcionamento por dia da semana (0 = domingo … 6 = sábado): lista de faixas [início, fim].
  hours jsonb not null default '{}'::jsonb,
  slot_minutes int not null default 60 check (slot_minutes in (30, 60)),
  min_minutes int not null default 60 check (min_minutes between 30 and 240),
  price_avulso numeric(10,2) not null default 110,
  price_mensalista numeric(10,2) not null default 100,
  price_evento numeric(10,2) not null default 100,
  whatsapp text,
  updated_at timestamptz not null default now()
);

-- ─── Quadras ─────────────────────────────────────────────────────────────────
create table if not exists public.arena_courts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  surface text not null default 'Areia',
  covered boolean not null default true,
  sports text[] not null default '{}',
  position int not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists arena_settings_updated_at on public.arena_settings;
create trigger arena_settings_updated_at before update on public.arena_settings
  for each row execute function public.tg_set_updated_at();
drop trigger if exists arena_courts_updated_at on public.arena_courts;
create trigger arena_courts_updated_at before update on public.arena_courts
  for each row execute function public.tg_set_updated_at();

alter table public.arena_settings enable row level security;
alter table public.arena_courts enable row level security;

drop policy if exists arena_settings_rw on public.arena_settings;
create policy arena_settings_rw on public.arena_settings for all to authenticated
  using (public.has_system('arena')) with check (public.has_system('arena'));
drop policy if exists arena_courts_rw on public.arena_courts;
create policy arena_courts_rw on public.arena_courts for all to authenticated
  using (public.has_system('arena')) with check (public.has_system('arena'));

-- Valores de partida: os mesmos cadastrados hoje no sistema que a Arena usa (a confirmar com o dono).
insert into public.arena_settings (id, hours) values (1, '{
  "0": [["08:00","14:00"]],
  "1": [["17:00","23:00"]],
  "2": [["17:00","23:00"]],
  "3": [["17:00","23:00"]],
  "4": [["17:00","23:00"]],
  "5": [["17:00","23:00"]],
  "6": [["08:00","09:00"],["15:00","19:00"]]
}'::jsonb) on conflict (id) do nothing;

insert into public.arena_courts (name, surface, covered, sports, position)
select 'Arena MALJJ', 'Areia', true, array['Vôlei','Beach Tennis','Futevôlei','Peteca'], 1
where not exists (select 1 from public.arena_courts);
