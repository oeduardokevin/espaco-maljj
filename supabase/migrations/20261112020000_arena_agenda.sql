-- Arena Maljj — etapa 2: clientes, reservas por hora e mensalistas.

create table if not exists public.arena_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  cpf text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists arena_clients_name_idx on public.arena_clients (lower(name));

-- Mensalista: o mesmo horário toda semana, com valor da hora combinado.
create table if not exists public.arena_series (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.arena_clients(id) on delete cascade,
  court_id uuid not null references public.arena_courts(id),
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  price_hour numeric(10,2) not null,
  starts_on date not null,
  ends_on date not null,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.arena_bookings (
  id uuid primary key default gen_random_uuid(),
  court_id uuid not null references public.arena_courts(id),
  client_id uuid references public.arena_clients(id) on delete set null,
  series_id uuid references public.arena_series(id) on delete set null,
  date date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  kind text not null default 'avulso' check (kind in ('avulso','mensalista','evento','aula')),
  title text,
  price numeric(10,2) not null default 0,
  payment_status text not null default 'pendente' check (payment_status in ('pendente','pago','parcial','isento')),
  paid_amount numeric(10,2) not null default 0,
  payment_method text check (payment_method in ('pix','dinheiro','cartao')),
  status text not null default 'ativa' check (status in ('ativa','cancelada')),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists arena_bookings_date_idx on public.arena_bookings (date, court_id) where status = 'ativa';
create index if not exists arena_bookings_client_idx on public.arena_bookings (client_id, date);
create index if not exists arena_bookings_series_idx on public.arena_bookings (series_id, date);

create trigger arena_clients_updated_at before update on public.arena_clients
  for each row execute function public.tg_set_updated_at();
create trigger arena_bookings_updated_at before update on public.arena_bookings
  for each row execute function public.tg_set_updated_at();

-- Dois jogos no mesmo horário da mesma quadra: o segundo é recusado.
create or replace function public.tg_arena_booking_overlap()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status <> 'ativa' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('arena:' || new.court_id::text || ':' || new.date::text));
  if exists (
    select 1 from public.arena_bookings b
    where b.court_id = new.court_id and b.date = new.date and b.status = 'ativa' and b.id <> new.id
      and b.start_time < new.end_time and b.end_time > new.start_time
  ) then
    raise exception 'O horário % de % já está ocupado.', to_char(new.start_time, 'HH24:MI'), to_char(new.date, 'DD/MM')
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger arena_bookings_overlap before insert or update of date, start_time, end_time, status, court_id
  on public.arena_bookings for each row execute function public.tg_arena_booking_overlap();

alter table public.arena_clients enable row level security;
alter table public.arena_series enable row level security;
alter table public.arena_bookings enable row level security;
create policy arena_clients_rw on public.arena_clients for all to authenticated
  using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_series_rw on public.arena_series for all to authenticated
  using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_bookings_rw on public.arena_bookings for all to authenticated
  using (public.has_system('arena')) with check (public.has_system('arena'));

-- Cria o mensalista e todos os jogos do período; datas ocupadas ficam de fora e voltam na resposta.
create or replace function public.arena_create_series(
  p_client uuid, p_court uuid, p_first date, p_start time, p_end time,
  p_months int, p_price_hour numeric, p_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_series uuid;
  v_last date := (p_first + make_interval(months => greatest(1, least(p_months, 12))))::date - 1;
  d date := p_first;
  v_price numeric := round(p_price_hour * extract(epoch from (p_end - p_start)) / 3600, 2);
  v_created int := 0;
  v_skipped text[] := '{}';
begin
  if not public.has_system('arena') then raise exception 'Sem acesso à Arena.' using errcode = '42501'; end if;
  if p_end <= p_start then raise exception 'O fim precisa ser depois do início.' using errcode = 'P0001'; end if;
  insert into public.arena_series (client_id, court_id, weekday, start_time, end_time, price_hour, starts_on, ends_on, notes)
  values (p_client, p_court, extract(dow from p_first)::int, p_start, p_end, p_price_hour, p_first, v_last, p_notes)
  returning id into v_series;
  while d <= v_last loop
    begin
      insert into public.arena_bookings (court_id, client_id, series_id, date, start_time, end_time, kind, price, notes)
      values (p_court, p_client, v_series, d, p_start, p_end, 'mensalista', v_price, p_notes);
      v_created := v_created + 1;
    exception when sqlstate 'P0001' then
      v_skipped := v_skipped || to_char(d, 'DD/MM');
    end;
    d := d + 7;
  end loop;
  return jsonb_build_object('series_id', v_series, 'created', v_created, 'skipped', to_jsonb(v_skipped));
end $$;
revoke all on function public.arena_create_series(uuid, uuid, date, time, time, int, numeric, text) from public, anon;
grant execute on function public.arena_create_series(uuid, uuid, date, time, time, int, numeric, text) to authenticated;
