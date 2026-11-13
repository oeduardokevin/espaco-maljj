-- Arena Maljj · Etapa 7: dados de exemplo para a apresentação.
-- Tudo o que é criado aqui fica marcado com demo = true e sai com um botão nas Configurações
-- (função arena_clear_demo). Nada de cliente real é tocado.

alter table public.arena_clients  add column if not exists demo boolean not null default false;
alter table public.arena_series   add column if not exists demo boolean not null default false;
alter table public.arena_bookings add column if not exists demo boolean not null default false;
alter table public.arena_expenses add column if not exists demo boolean not null default false;
alter table public.arena_students add column if not exists demo boolean not null default false;

create or replace function public.arena_has_demo()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_system('arena') and (
    exists (select 1 from public.arena_bookings where demo) or exists (select 1 from public.arena_students where demo)
    or exists (select 1 from public.arena_expenses where demo) or exists (select 1 from public.arena_clients where demo));
$$;

create or replace function public.arena_clear_demo()
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; k int;
begin
  if not public.has_system('arena') then raise exception 'Sem acesso à Arena.' using errcode = '42501'; end if;
  delete from public.arena_bookings where demo; get diagnostics k = row_count; n := n + k;
  delete from public.arena_series where demo;   get diagnostics k = row_count; n := n + k;
  delete from public.arena_expenses where demo; get diagnostics k = row_count; n := n + k;
  delete from public.arena_students where demo; get diagnostics k = row_count; n := n + k;  -- leva matrículas, mensalidades e presença
  delete from public.arena_clients c where c.demo
    and not exists (select 1 from public.arena_bookings b where b.client_id = c.id);
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;

revoke all on function public.arena_has_demo() from public, anon;
revoke all on function public.arena_clear_demo() from public, anon;
grant execute on function public.arena_has_demo() to authenticated;
grant execute on function public.arena_clear_demo() to authenticated;

-- Gera os dados (rodado uma vez pelo administrador; não fica disponível no app).
create or replace function public.arena_seed_demo()
returns text language plpgsql security definer set search_path = public as $$
declare
  s public.arena_settings;
  v_court uuid;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_from date := v_today - 63;
  v_to date := v_today + 21;
  d date; h int; r jsonb; v_s int; v_e int; p numeric; x numeric;
  v_clients uuid[]; v_cli uuid; v_id uuid; v_status text; v_paid numeric; v_method text;
  v_series record; v_sid uuid; v_m date; v_count int := 0;
  names text[] := array['Rafael Gomes','Juliana Prado','Bruno Martins','Camila Rocha','Diego Fernandes','Larissa Souza','Thiago Alves',
    'Patrícia Lima','Gustavo Ribeiro','Fernanda Costa','Lucas Pereira','Mariana Dias','Felipe Araújo','Aline Barbosa','Renato Carvalho','Bianca Teixeira'];
  students text[] := array['Ana Clara','Pedro Henrique','Maria Eduarda','João Vitor','Sofia Mendes','Enzo Gabriel','Laura Cristina','Miguel Santos',
    'Valentina Rocha','Arthur Lima','Helena Duarte','Davi Lucas','Alice Moreira','Gabriel Nunes','Manuela Pires','Heitor Campos','Isabela Freitas','Samuel Vieira'];
begin
  if exists (select 1 from public.arena_bookings where demo) then return 'já existem dados de exemplo'; end if;
  perform setseed(0.42);
  select * into s from public.arena_settings where id = 1;
  select id into v_court from public.arena_courts where active order by position limit 1;

  -- Clientes
  with ins as (
    insert into public.arena_clients (name, phone, notes, demo)
    select n, '3199' || lpad((1000000 + (random() * 8999999)::int)::text, 7, '0'), 'Cliente de exemplo', true from unnest(names) n
    returning id)
  select array_agg(id) into v_clients from ins;

  -- Mensalistas (mesmo horário toda semana)
  for v_series in
    select * from (values (1, '19:00'::time, '20:00'::time, 1, 100), (2, '19:00', '21:00', 2, 95), (3, '20:00', '21:00', 3, 100),
                          (4, '19:00', '20:00', 4, 100), (5, '20:00', '22:00', 5, 95), (0, '09:00', '11:00', 6, 100)) t(wd, st, en, ci, pr)
  loop
    insert into public.arena_series (client_id, court_id, weekday, start_time, end_time, price_hour, starts_on, ends_on, demo)
    values (v_clients[v_series.ci], v_court, v_series.wd, v_series.st, v_series.en, v_series.pr, v_from, v_today + 120, true)
    returning id into v_sid;
    d := v_from;
    while d <= v_to loop
      if extract(dow from d)::int = v_series.wd then
        begin
          insert into public.arena_bookings (court_id, client_id, series_id, date, start_time, end_time, kind, price, demo)
          values (v_court, v_clients[v_series.ci], v_sid, d, v_series.st, v_series.en, 'mensalista',
                  round(v_series.pr * extract(epoch from (v_series.en - v_series.st)) / 3600, 2), true);
          v_count := v_count + 1;
        exception when others then null;
        end;
      end if;
      d := d + 1;
    end loop;
  end loop;

  -- Avulsos e eventos nas horas que sobraram
  d := v_from;
  while d <= v_to loop
    for r in select * from jsonb_array_elements(coalesce(s.hours -> extract(dow from d)::int::text, '[]'::jsonb)) loop
      v_s := split_part(r ->> 0, ':', 1)::int; v_e := split_part(r ->> 1, ':', 1)::int;
      h := v_s;
      while h < least(v_e, 23) loop
        p := case when h >= 19 and h <= 20 then 0.72 when h = 18 or h = 21 then 0.55 when h >= 22 then 0.3 when h = 17 then 0.3
                  when h between 9 and 12 then 0.45 when h between 15 and 18 then 0.5 else 0.25 end;
        if d > v_today then p := p * (0.75 - (d - v_today) * 0.03); end if;
        x := random();
        if extract(dow from d)::int = 6 and h = 15 and x < 0.45 then
          -- evento de sábado (2 horas)
          begin
            insert into public.arena_bookings (court_id, client_id, date, start_time, end_time, kind, title, price, demo)
            values (v_court, v_clients[1 + (random() * 15)::int], d, make_time(h, 0, 0), make_time(h + 2, 0, 0), 'evento',
                    (array['Aniversário do Léo','Confraternização da firma','Torneio de duplas','Chá revelação na areia'])[1 + (random() * 3)::int],
                    s.price_evento * 2, true);
            v_count := v_count + 1; h := h + 2; continue;
          exception when others then null;
          end;
        elsif x < p then
          begin
            insert into public.arena_bookings (court_id, client_id, date, start_time, end_time, kind, price, demo)
            values (v_court, v_clients[1 + (random() * 15)::int], d, make_time(h, 0, 0), make_time(h + 1, 0, 0), 'avulso', s.price_avulso, true);
            v_count := v_count + 1;
          exception when others then null;
          end;
        end if;
        h := h + 1;
      end loop;
    end loop;
    d := d + 1;
  end loop;

  -- Pagamentos: jogos passados quase todos pagos; os de hoje em diante, em aberto.
  for v_id, d, p in select id, date, price from public.arena_bookings where demo and date < v_today loop
    x := random();
    v_status := case when x < 0.84 then 'pago' when x < 0.91 then 'parcial' else 'pendente' end;
    v_paid := case v_status when 'pago' then p when 'parcial' then round(p / 2, 2) else 0 end;
    x := random();
    v_method := case when v_status = 'pendente' then null when x < 0.7 then 'pix' when x < 0.9 then 'dinheiro' else 'cartao' end;
    update public.arena_bookings set payment_status = v_status, paid_amount = v_paid, payment_method = v_method where id = v_id;
    if v_status <> 'pendente' then
      update public.arena_bookings set paid_at = least(d + (random() * 2)::int, v_today) where id = v_id;
    end if;
  end loop;

  -- Despesas de cada mês
  v_m := date_trunc('month', v_from)::date;
  while v_m <= v_today loop
    insert into public.arena_expenses (date, description, category, amount, payment_method, demo) values
      (least(v_m + 4, v_today),  'Salário do zelador', 'Funcionários', 1300, 'pix', true),
      (least(v_m + 9, v_today),  'Conta de luz (refletores)', 'Energia', round((360 + random() * 110)::numeric, 2), 'boleto', true),
      (least(v_m + 11, v_today), 'Conta de água', 'Água', round((80 + random() * 35)::numeric, 2), 'boleto', true),
      (least(v_m + 16, v_today), 'Bolas e rede nova', 'Material', round((140 + random() * 120)::numeric, 2), 'cartao', true);
    if extract(month from v_m)::int % 2 = 0 then
      insert into public.arena_expenses (date, description, category, amount, payment_method, demo)
      values (least(v_m + 19, v_today), 'Reposição e nivelamento da areia', 'Manutenção', round((480 + random() * 220)::numeric, 2), 'pix', true);
    end if;
    v_m := (v_m + interval '1 month')::date;
  end loop;

  -- Escolinha: alunos, matrículas e mensalidades dos últimos meses
  declare c record; i int := 1; v_stu uuid; v_enr uuid; k int;
  begin
    for c in select * from public.arena_classes where active order by weekday, start_time loop
      for k in 1 .. least(c.capacity, 2 + (random() * 3)::int) loop
        exit when i > array_length(students, 1);
        insert into public.arena_students (name, phone, guardian_name, guardian_phone, birthdate, demo)
        values (students[i], case when random() < 0.5 then '3198' || lpad((1000000 + (random() * 8999999)::int)::text, 7, '0') end,
                case when random() < 0.5 then 'Responsável de ' || split_part(students[i], ' ', 1) end,
                '3197' || lpad((1000000 + (random() * 8999999)::int)::text, 7, '0'),
                (v_today - ((9 + random() * 30) * 365)::int), true)
        returning id into v_stu;
        insert into public.arena_enrollments (student_id, class_id, monthly_price, due_day, started_on)
        values (v_stu, c.id, c.monthly_price, (array[5, 10, 15])[1 + (random() * 2)::int], date_trunc('month', v_from)::date)
        returning id into v_enr;
        v_m := date_trunc('month', v_from)::date;
        while v_m <= v_today loop
          d := v_m + ((select due_day from public.arena_enrollments where id = v_enr) - 1);
          x := random();
          insert into public.arena_fees (enrollment_id, student_id, class_id, ref_month, due_date, amount, status, paid_at, payment_method)
          values (v_enr, v_stu, c.id, v_m, d, c.monthly_price,
                  case when d <= v_today and x < 0.85 then 'pago' else 'pendente' end,
                  case when d <= v_today and x < 0.85 then least(d + (random() * 4)::int, v_today) end,
                  case when d <= v_today and x < 0.85 then (case when random() < 0.8 then 'pix' else 'dinheiro' end) end);
          v_m := (v_m + interval '1 month')::date;
        end loop;
        i := i + 1;
      end loop;
    end loop;
  end;

  return v_count || ' jogos criados';
end $$;
revoke all on function public.arena_seed_demo() from public, anon, authenticated;
