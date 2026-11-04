-- ============================================================================
-- Espaço Maljj — base de acesso ao painel
--
-- Só quem tem perfil nesta tabela é "equipe" e enxerga dados do sistema.
-- Mesmo que alguém consiga criar uma conta no Auth, sem perfil não vê nada:
-- todas as políticas do sistema usam public.is_staff().
--
-- Perfis:
--   owner → dona do espaço (no 1º acesso precisa trocar a senha: onboarding)
--   admin → administrador técnico (acesso total, troca a senha só em Configurações)
-- ============================================================================

create table if not exists public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  email                 text not null,
  full_name             text not null default '',
  role                  text not null default 'owner' check (role in ('owner', 'admin')),
  must_change_password  boolean not null default false,
  password_changed_at   timestamptz,
  onboarded_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

comment on table public.profiles is 'Equipe com acesso ao painel do Espaço Maljj.';
comment on column public.profiles.must_change_password is
  'true = no próximo login a pessoa passa pelo primeiro acesso e define a própria senha.';

alter table public.profiles enable row level security;

-- ─── Quem é da equipe ───────────────────────────────────────────────────────
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid());
$$;


-- ─── updated_at automático ─────────────────────────────────────────────────
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.tg_set_updated_at();

-- ─── Políticas ─────────────────────────────────────────────────────────────
-- Equipe vê a equipe (são só 2 pessoas; útil para mostrar quem fez o quê).
drop policy if exists "equipe lê perfis" on public.profiles;
create policy "equipe lê perfis"
  on public.profiles for select
  to authenticated
  using (public.is_staff());

-- Cada um só altera o próprio nome. Papel e flags mudam por função própria.
drop policy if exists "cada um edita o próprio perfil" on public.profiles;
create policy "cada um edita o próprio perfil"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());


-- ─── Primeiro acesso / troca de senha ──────────────────────────────────────
-- Chamada pelo app logo depois de auth.updateUser({ password }) dar certo.
create or replace function public.mark_password_changed(p_full_name text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;

  update public.profiles
     set must_change_password = false,
         password_changed_at  = now(),
         onboarded_at         = coalesce(onboarded_at, now()),
         full_name            = coalesce(nullif(trim(p_full_name), ''), full_name)
   where id = auth.uid();
end;
$$;
