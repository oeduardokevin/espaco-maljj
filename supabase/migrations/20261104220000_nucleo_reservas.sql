-- ============================================================================
-- Espaço Maljj — núcleo do sistema (etapa 2)
--
-- Tabelas: configurações (valores/sinal/Pix), feriados, clientes, reservas,
-- bloqueios (manutenção), pagamentos, categorias de despesa e despesas.
-- Segurança: tudo só para a equipe (public.is_staff()). O site público só vê
-- feriados ativos e a disponibilidade de datas (sem dados de clientes).
-- ============================================================================

-- ─── Configurações (linha única) ────────────────────────────────────────────
create table if not exists public.settings (
  id                   int primary key default 1 check (id = 1),
  price_weekday        numeric(10,2) not null default 500,
  price_weekend        numeric(10,2) not null default 900,   -- sábado, domingo e feriado
  addon_gas            numeric(10,2) not null default 40,
  addon_fliperama      numeric(10,2) not null default 30,
  package_natal        numeric(10,2),                         -- 24 + 25/12 (a definir)
  package_ano_novo     numeric(10,2),                         -- 31/12 + 01/01 (a definir)
  deposit_percent      numeric(5,2)  not null default 30,
  remaining_due_days   int,                                   -- dias antes do evento (a definir)
  pix_key              text not null default '46941905000167',
  pix_key_type         text not null default 'cnpj',
  pix_holder           text not null default 'Espaço Maljj LTDA',
  pix_bank             text not null default 'Banco Inter',
  capacity             int  not null default 100,
  time_slots           jsonb not null default '["09:00-21:00","10:00-22:00","11:00-23:00"]'::jsonb,
  backup_email         text,
  updated_at           timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ─── Feriados (nacionais pré-carregados + estaduais/municipais editáveis) ────
create table if not exists public.holidays (
  id         uuid primary key default gen_random_uuid(),
  date       date not null unique,
  name       text not null,
  scope      text not null default 'municipal'
             check (scope in ('nacional', 'estadual', 'municipal', 'facultativo')),
  active     boolean not null default true,   -- ativo = cobra preço de fim de semana
  auto       boolean not null default false,  -- gerado automaticamente
  created_at timestamptz not null default now()
);

-- Páscoa (algoritmo de Meeus/Butcher) para os feriados móveis.
create or replace function public.easter_date(p_year int)
returns date
language plpgsql
immutable
set search_path = public
as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int; mo int; dy int;
begin
  a := p_year % 19; b := p_year / 100; c := p_year % 100;
  d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - d - g + 15) % 30; i := c / 4; k := c % 4;
  l := (32 + 2 * e + 2 * i - h - k) % 7; m := (a + 11 * h + 22 * l) / 451;
  mo := (h + l - 7 * m + 114) / 31; dy := ((h + l - 7 * m + 114) % 31) + 1;
  return make_date(p_year, mo, dy);
end;
$$;

-- Gera os feriados nacionais de um intervalo de anos (não mexe nos editados).
create or replace function public.seed_national_holidays(p_from int, p_to int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare y int; e date; n int := 0; c int;
begin
  for y in p_from..p_to loop
    e := public.easter_date(y);
    insert into public.holidays (date, name, scope, active, auto) values
      (make_date(y, 1, 1),   'Confraternização Universal',       'nacional',    true,  true),
      (e - 48,               'Carnaval (segunda)',               'facultativo', false, true),
      (e - 47,               'Carnaval (terça)',                 'facultativo', false, true),
      (e - 2,                'Sexta-feira Santa',                'nacional',    true,  true),
      (make_date(y, 4, 21),  'Tiradentes',                       'nacional',    true,  true),
      (make_date(y, 5, 1),   'Dia do Trabalho',                  'nacional',    true,  true),
      (e + 60,               'Corpus Christi',                   'facultativo', false, true),
      (make_date(y, 9, 7),   'Independência do Brasil',          'nacional',    true,  true),
      (make_date(y, 10, 12), 'Nossa Senhora Aparecida',          'nacional',    true,  true),
      (make_date(y, 11, 2),  'Finados',                          'nacional',    true,  true),
      (make_date(y, 11, 15), 'Proclamação da República',         'nacional',    true,  true),
      (make_date(y, 11, 20), 'Dia Nacional de Zumbi e da Consciência Negra', 'nacional', true, true),
      (make_date(y, 12, 25), 'Natal',                            'nacional',    true,  true)
    on conflict (date) do nothing;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  return n;
end;
$$;

select public.seed_national_holidays(2026, 2035);

-- ─── Clientes ───────────────────────────────────────────────────────────────
create table if not exists public.clients (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  cpf          text unique check (cpf is null or cpf ~ '^\d{11}$'),   -- só dígitos
  phone        text,                                                -- só dígitos com DDD
  email        text,
  cep          text,
  street       text,
  number       text,
  complement   text,
  district     text,
  city         text,
  state        text,
  address_raw  text,            -- endereço como veio da importação
  notes        text,
  source       text not null default 'painel' check (source in ('importacao', 'site', 'painel')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists clients_name_idx on public.clients (lower(name));
create index if not exists clients_phone_idx on public.clients (phone);

-- ─── Reservas (locações) ────────────────────────────────────────────────────
create table if not exists public.reservations (
  id                  uuid primary key default gen_random_uuid(),
  client_id           uuid not null references public.clients (id) on delete restrict,
  event_date          date not null,
  event_date_end      date,                     -- pacotes de 2 datas (Natal / Ano Novo)
  kind                text not null default 'diaria' check (kind in ('diaria', 'natal', 'ano_novo')),
  time_slot           text,                     -- ex.: '10:00-22:00' (null = não informado)
  addon_gas           boolean not null default false,
  addon_fliperama     boolean not null default false,
  base_value          numeric(10,2),
  addons_value        numeric(10,2) not null default 0,
  total_value         numeric(10,2),            -- null = a definir (ex.: pacote sem valor)
  deposit_percent     numeric(5,2) not null default 30,
  status              text not null default 'reservada'
                      check (status in ('pre_reserva', 'reservada', 'cancelada')),
  payment_status      text not null default 'pendente'
                      check (payment_status in ('nao_informado', 'pendente', 'sinal_pago', 'pago')),
  remaining_due_date  date,
  source              text not null default 'painel' check (source in ('importacao', 'site', 'painel')),
  import_data         jsonb,                    -- linha original do PDF importado
  notes               text,
  cancelled_at        timestamptz,
  cancel_reason       text,
  created_by          uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (event_date_end is null or event_date_end > event_date)
);
create index if not exists reservations_date_idx on public.reservations (event_date);
create index if not exists reservations_client_idx on public.reservations (client_id);

-- ─── Bloqueios (manutenção e afins) — motivo obrigatório ─────────────────────
create table if not exists public.blocks (
  id          uuid primary key default gen_random_uuid(),
  date        date not null unique,
  reason      text not null check (length(trim(reason)) > 0),
  source      text not null default 'painel' check (source in ('importacao', 'painel')),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

-- ─── Pagamentos ─────────────────────────────────────────────────────────────
create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  reservation_id  uuid not null references public.reservations (id) on delete restrict,
  amount          numeric(10,2) not null check (amount > 0),
  paid_at         date not null default current_date,
  kind            text not null default 'sinal' check (kind in ('sinal', 'restante', 'parcial', 'outro')),
  method          text not null default 'pix' check (method in ('pix', 'dinheiro', 'cartao', 'transferencia', 'outro')),
  receipt_path    text,
  notes           text,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now()
);
create index if not exists payments_reservation_idx on public.payments (reservation_id);
create index if not exists payments_paid_at_idx on public.payments (paid_at);

-- ─── Despesas ───────────────────────────────────────────────────────────────
create table if not exists public.expense_categories (
  id     uuid primary key default gen_random_uuid(),
  name   text not null unique,
  sort   int not null default 0
);
insert into public.expense_categories (name, sort) values
  ('Funcionários', 1), ('Limpeza', 2), ('Manutenção', 3), ('Piscina', 4),
  ('Energia (CEMIG)', 5), ('Água (COPASA)', 6), ('Internet', 7), ('Gás', 8),
  ('Impostos e taxas', 9), ('Compras', 10), ('Outros', 99)
on conflict (name) do nothing;

create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid not null references public.expense_categories (id) on delete restrict,
  description  text not null,
  amount       numeric(10,2) not null check (amount > 0),
  date         date not null default current_date,
  paid         boolean not null default true,
  notes        text,
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (date);

-- ─── updated_at ─────────────────────────────────────────────────────────────
create trigger settings_updated_at before update on public.settings
  for each row execute function public.tg_set_updated_at();
create trigger clients_updated_at before update on public.clients
  for each row execute function public.tg_set_updated_at();
create trigger reservations_updated_at before update on public.reservations
  for each row execute function public.tg_set_updated_at();

-- ─── Regras de data ─────────────────────────────────────────────────────────
-- Uma data está ocupada se tem reserva ativa (inclusive o 2º dia de pacote) ou bloqueio.
create or replace function public.date_is_busy(p_date date, p_ignore uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.reservations r
     where r.status <> 'cancelada'
       and (p_ignore is null or r.id <> p_ignore)
       and p_date between r.event_date and coalesce(r.event_date_end, r.event_date)
  ) or exists (select 1 from public.blocks b where b.date = p_date);
$$;

-- Reserva nova (site ou painel) não pode cair em data ocupada.
-- As importadas entram como vieram e os conflitos aparecem na agenda.
create or replace function public.tg_reservation_check_date()
returns trigger
language plpgsql
set search_path = public
as $$
declare d date;
begin
  if new.source = 'importacao' or new.status = 'cancelada' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.event_date = old.event_date
     and coalesce(new.event_date_end, new.event_date) = coalesce(old.event_date_end, old.event_date)
     and old.status <> 'cancelada' then
    return new;
  end if;
  d := new.event_date;
  while d <= coalesce(new.event_date_end, new.event_date) loop
    if public.date_is_busy(d, new.id) then
      raise exception 'A data % já está ocupada.', to_char(d, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    d := d + 1;
  end loop;
  return new;
end;
$$;

create trigger reservations_check_date before insert or update on public.reservations
  for each row execute function public.tg_reservation_check_date();

-- Status do pagamento acompanha o que foi registrado.
create or replace function public.recalc_payment_status(p_reservation uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record; paid numeric;
begin
  select * into r from public.reservations where id = p_reservation;
  if not found then return; end if;
  select coalesce(sum(amount), 0) into paid from public.payments where reservation_id = p_reservation;

  update public.reservations set payment_status =
    case
      when paid = 0 then (case when r.source = 'importacao' and r.payment_status = 'nao_informado' then 'nao_informado' else 'pendente' end)
      when r.total_value is not null and paid >= r.total_value then 'pago'
      when r.total_value is not null and paid >= round(r.total_value * r.deposit_percent / 100, 2) then 'sinal_pago'
      when r.total_value is null then 'sinal_pago'
      else 'pendente'
    end
  where id = p_reservation;
end;
$$;

create or replace function public.tg_payments_recalc()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform public.recalc_payment_status(coalesce(new.reservation_id, old.reservation_id));
  if tg_op = 'UPDATE' and new.reservation_id <> old.reservation_id then
    perform public.recalc_payment_status(old.reservation_id);
  end if;
  return null;
end;
$$;

create trigger payments_recalc after insert or update or delete on public.payments
  for each row execute function public.tg_payments_recalc();

-- ─── Visão para a agenda/listas (respeita o RLS de quem consulta) ────────────
create or replace view public.reservation_overview
with (security_invoker = true) as
select
  r.*,
  c.name  as client_name,
  c.phone as client_phone,
  c.email as client_email,
  c.cpf   as client_cpf,
  coalesce(p.paid_total, 0)::numeric(10,2)                                  as paid_total,
  case when r.total_value is null then null
       else greatest(r.total_value - coalesce(p.paid_total, 0), 0) end::numeric(10,2) as remaining,
  (select count(*) from public.reservations o
     where o.id <> r.id and o.status <> 'cancelada' and r.status <> 'cancelada'
       and o.event_date <= coalesce(r.event_date_end, r.event_date)
       and coalesce(o.event_date_end, o.event_date) >= r.event_date)::int  as conflicts
from public.reservations r
join public.clients c on c.id = r.client_id
left join (select reservation_id, sum(amount) as paid_total from public.payments group by 1) p
  on p.reservation_id = r.id;

-- ─── Disponibilidade pública (site) — sem nenhum dado pessoal ───────────────
create or replace function public.get_availability(p_from date, p_to date)
returns table (date date, state text)
language sql
stable
security definer
set search_path = public
as $$
  with days as (
    select d::date as date from generate_series(p_from, least(p_to, p_from + 800), interval '1 day') d
  )
  select days.date,
         case
           when exists (select 1 from public.blocks b where b.date = days.date) then 'indisponivel'
           when exists (select 1 from public.reservations r
                         where r.status <> 'cancelada'
                           and days.date between r.event_date and coalesce(r.event_date_end, r.event_date)) then 'ocupado'
           else 'livre'
         end
  from days;
$$;

-- ─── RLS ────────────────────────────────────────────────────────────────────
alter table public.settings           enable row level security;
alter table public.holidays           enable row level security;
alter table public.clients            enable row level security;
alter table public.reservations       enable row level security;
alter table public.blocks             enable row level security;
alter table public.payments           enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses           enable row level security;

create policy "equipe" on public.settings           for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.holidays           for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.clients            for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.reservations       for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.blocks             for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.payments           for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.expense_categories for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.expenses           for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Site público: só feriados ativos (para mostrar o preço de fim de semana).
create policy "site vê feriados ativos" on public.holidays for select to anon using (active);
