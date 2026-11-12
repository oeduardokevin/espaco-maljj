-- Arena Maljj — etapa 3: escolinha (professores, turmas, alunos, matrículas, mensalidades e frequência).

create table if not exists public.arena_teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.arena_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sport text not null,
  teacher_id uuid references public.arena_teachers(id) on delete set null,
  court_id uuid not null references public.arena_courts(id),
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  capacity int not null default 10 check (capacity > 0),
  monthly_price numeric(10,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.arena_students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  birthdate date,
  guardian_name text,
  guardian_phone text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.arena_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.arena_students(id) on delete cascade,
  class_id uuid not null references public.arena_classes(id) on delete cascade,
  status text not null default 'ativa' check (status in ('ativa','espera','cancelada')),
  monthly_price numeric(10,2) not null,
  due_day int not null default 10 check (due_day between 1 and 28),
  started_on date not null default current_date,
  created_at timestamptz not null default now()
);
create unique index if not exists arena_enrollments_unique on public.arena_enrollments (student_id, class_id) where status <> 'cancelada';

create table if not exists public.arena_fees (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.arena_enrollments(id) on delete cascade,
  student_id uuid not null references public.arena_students(id) on delete cascade,
  class_id uuid not null references public.arena_classes(id) on delete cascade,
  ref_month date not null,
  due_date date not null,
  amount numeric(10,2) not null,
  status text not null default 'pendente' check (status in ('pendente','pago','isento')),
  paid_at date,
  payment_method text check (payment_method in ('pix','dinheiro','cartao')),
  created_at timestamptz not null default now(),
  unique (enrollment_id, ref_month)
);
create index if not exists arena_fees_month_idx on public.arena_fees (ref_month);

create table if not exists public.arena_attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.arena_classes(id) on delete cascade,
  student_id uuid not null references public.arena_students(id) on delete cascade,
  date date not null,
  present boolean not null default true,
  unique (class_id, student_id, date)
);

alter table public.arena_teachers enable row level security;
alter table public.arena_classes enable row level security;
alter table public.arena_students enable row level security;
alter table public.arena_enrollments enable row level security;
alter table public.arena_fees enable row level security;
alter table public.arena_attendance enable row level security;
create policy arena_teachers_rw on public.arena_teachers for all to authenticated using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_classes_rw on public.arena_classes for all to authenticated using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_students_rw on public.arena_students for all to authenticated using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_enrollments_rw on public.arena_enrollments for all to authenticated using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_fees_rw on public.arena_fees for all to authenticated using (public.has_system('arena')) with check (public.has_system('arena'));
create policy arena_attendance_rw on public.arena_attendance for all to authenticated using (public.has_system('arena')) with check (public.has_system('arena'));

-- As aulas ocupam a quadra toda semana: uma reserva no mesmo horário de uma turma ativa é recusada.
create or replace function public.tg_arena_booking_overlap()
returns trigger language plpgsql set search_path = public as $$
declare v_class text;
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
  select c.name into v_class from public.arena_classes c
   where c.active and c.court_id = new.court_id and c.weekday = extract(dow from new.date)::int
     and c.start_time < new.end_time and c.end_time > new.start_time
   limit 1;
  if v_class is not null then
    raise exception 'O horário % de % é da turma %.', to_char(new.start_time, 'HH24:MI'), to_char(new.date, 'DD/MM'), v_class
      using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Gera as mensalidades do mês para quem está matriculado (pode rodar várias vezes: não duplica).
create or replace function public.arena_generate_fees(p_month date)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  v_last date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_count int;
begin
  if not public.has_system('arena') then raise exception 'Sem acesso à Arena.' using errcode = '42501'; end if;
  insert into public.arena_fees (enrollment_id, student_id, class_id, ref_month, due_date, amount)
  select e.id, e.student_id, e.class_id, v_first,
         make_date(extract(year from v_first)::int, extract(month from v_first)::int, least(e.due_day, extract(day from v_last)::int)),
         e.monthly_price
    from public.arena_enrollments e
    join public.arena_classes c on c.id = e.class_id and c.active
   where e.status = 'ativa' and e.started_on <= v_last
  on conflict (enrollment_id, ref_month) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.arena_generate_fees(date) from public, anon;
grant execute on function public.arena_generate_fees(date) to authenticated;

-- Professores e turmas de partida: os mesmos que a Arena tem hoje (sem alunos).
insert into public.arena_teachers (name)
select n from unnest(array['João Marcos','Marcos Souza','Rodrigo']) n
where not exists (select 1 from public.arena_teachers);

insert into public.arena_classes (name, sport, teacher_id, court_id, weekday, start_time, end_time, capacity, monthly_price)
select t.name, t.sport, (select id from public.arena_teachers where name = t.teacher limit 1), (select id from public.arena_courts order by position limit 1),
       t.weekday, t.st::time, t.en::time, t.cap, t.price
from (values
  ('Beach Tennis Domingo 8h', 'Beach Tennis', 'Marcos Souza', 0, '08:00', '09:00', 6, 150),
  ('Futevôlei Segunda 18h', 'Futevôlei', 'Rodrigo', 1, '18:00', '19:00', 10, 135),
  ('Beach Tennis Quarta 17h', 'Beach Tennis', 'Marcos Souza', 3, '17:00', '18:00', 12, 150),
  ('Vôlei Quarta 18h', 'Vôlei', 'João Marcos', 3, '18:00', '19:00', 12, 140),
  ('Futevôlei Quinta 20h', 'Futevôlei', 'Rodrigo', 4, '20:00', '21:00', 10, 135),
  ('Beach Tennis Sábado 8h', 'Beach Tennis', 'Marcos Souza', 6, '08:00', '09:00', 8, 150),
  ('Vôlei Sábado 15h', 'Vôlei', 'João Marcos', 6, '15:00', '16:00', 20, 140)
) as t(name, sport, teacher, weekday, st, en, cap, price)
where not exists (select 1 from public.arena_classes);
