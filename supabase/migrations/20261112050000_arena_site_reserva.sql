-- Arena Maljj · Etapa 5: site público de reserva.
-- O cliente escolhe dia, horário e duração; a reserva nasce "segurada" por alguns minutos
-- até ele mandar o comprovante do Pix. Sem comprovante, o horário volta a ficar livre sozinho.

-- ─── Configurações do site ───────────────────────────────────────────────────
alter table public.arena_settings
  add column if not exists pix_key text,
  add column if not exists pix_key_type text,
  add column if not exists pix_holder text,
  add column if not exists pix_bank text,
  add column if not exists address text,
  add column if not exists site_open boolean not null default true,
  add column if not exists site_days_ahead int not null default 21 check (site_days_ahead between 1 and 90),
  add column if not exists hold_minutes int not null default 30 check (hold_minutes between 10 and 240);

-- Mesmo CNPJ do Espaço: começa com a mesma chave Pix (pode trocar nas configurações da Arena).
update public.arena_settings a
   set pix_key = coalesce(a.pix_key, s.pix_key),
       pix_key_type = coalesce(a.pix_key_type, s.pix_key_type),
       pix_holder = coalesce(a.pix_holder, s.pix_holder),
       pix_bank = coalesce(a.pix_bank, s.pix_bank),
       address = coalesce(a.address, 'Rua Candelária, 380 · Botafogo, Justinópolis · Ribeirão das Neves')
  from (select pix_key, pix_key_type, pix_holder, pix_bank from public.settings limit 1) s
 where a.id = 1;

-- ─── Reservas vindas do site ─────────────────────────────────────────────────
alter table public.arena_bookings
  add column if not exists source text not null default 'equipe' check (source in ('equipe','site')),
  add column if not exists public_token text unique,
  add column if not exists hold_until timestamptz,
  add column if not exists receipt_path text,
  add column if not exists receipt_at timestamptz;

create index if not exists arena_bookings_site_idx on public.arena_bookings (source, status) where source = 'site';

-- Solta horários segurados que passaram do prazo sem comprovante.
create or replace function public.arena_expire_holds()
returns int language sql security definer set search_path = public as $$
  with x as (
    update public.arena_bookings
       set status = 'cancelada', notes = trim(coalesce(notes, '') || ' Reserva do site expirou sem pagamento.')
     where source = 'site' and status = 'ativa' and payment_status = 'pendente'
       and receipt_path is null and hold_until is not null and hold_until < now()
    returning 1)
  select count(*)::int from x;
$$;
revoke all on function public.arena_expire_holds() from public, anon;
grant execute on function public.arena_expire_holds() to authenticated;

-- Roda sozinho a cada 5 minutos.
do $$ begin
  perform cron.unschedule('arena-expirar-reservas-site') where exists (select 1 from cron.job where jobname = 'arena-expirar-reservas-site');
  perform cron.schedule('arena-expirar-reservas-site', '*/5 * * * *', 'select public.arena_expire_holds()');
end $$;

-- ─── Funções públicas (o site não enxerga tabelas, só estas funções) ─────────

-- Dados da vitrine: nome, horários, preço e quadra. Nada de clientes.
create or replace function public.arena_public_info()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', s.name, 'hours', s.hours, 'slot_minutes', s.slot_minutes, 'min_minutes', s.min_minutes,
    'price', s.price_avulso, 'whatsapp', s.whatsapp, 'address', s.address,
    'open', s.site_open and s.pix_key is not null, 'days_ahead', s.site_days_ahead, 'hold_minutes', s.hold_minutes,
    'court', (select jsonb_build_object('name', c.name, 'surface', c.surface, 'covered', c.covered, 'sports', c.sports)
                from public.arena_courts c where c.active order by c.position limit 1),
    'today', (now() at time zone 'America/Sao_Paulo')::date,
    'now', to_char(now() at time zone 'America/Sao_Paulo', 'HH24:MI')
  ) from public.arena_settings s where s.id = 1;
$$;

-- Horários ocupados num intervalo de dias (só início/fim, sem nomes). Inclui as aulas da escolinha.
create or replace function public.arena_public_busy(p_from date, p_to date)
returns table (date date, start_time time, end_time time)
language sql stable security definer set search_path = public as $$
  select b.date, b.start_time, b.end_time
    from public.arena_bookings b
   where b.status = 'ativa' and b.date between p_from and least(p_to, p_from + 62)
     and not (b.source = 'site' and b.payment_status = 'pendente' and b.receipt_path is null and b.hold_until < now())
  union all
  select d::date, c.start_time, c.end_time
    from generate_series(p_from, least(p_to, p_from + 62), interval '1 day') d
    join public.arena_classes c on c.active and c.weekday = extract(dow from d)::int;
$$;

-- Cria a reserva segurada. Devolve o código (token) da página de pagamento.
create or replace function public.arena_public_book(
  p_date date, p_start time, p_minutes int, p_name text, p_phone text
) returns text language plpgsql security definer set search_path = public as $$
declare
  s public.arena_settings;
  v_court uuid;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_now time := (now() at time zone 'America/Sao_Paulo')::time;
  v_end time;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_client uuid;
  v_token text := replace(gen_random_uuid()::text, '-', '');
  v_ok boolean := false;
  r jsonb;
begin
  select * into s from public.arena_settings where id = 1;
  if not s.site_open or s.pix_key is null then raise exception 'As reservas pelo site estão pausadas. Chame a Arena no WhatsApp.' using errcode = 'P0001'; end if;
  if length(v_name) < 3 then raise exception 'Informe seu nome.' using errcode = 'P0001'; end if;
  if length(v_phone) not between 10 and 13 then raise exception 'Informe um WhatsApp válido com DDD.' using errcode = 'P0001'; end if;
  if p_minutes is null or p_minutes < s.min_minutes or p_minutes > 360 or p_minutes % s.slot_minutes <> 0 then
    raise exception 'Duração inválida.' using errcode = 'P0001';
  end if;
  if p_date < v_today or p_date > v_today + s.site_days_ahead then raise exception 'Escolha uma data dos próximos % dias.', s.site_days_ahead using errcode = 'P0001'; end if;
  if p_date = v_today and p_start <= v_now then raise exception 'Esse horário já passou.' using errcode = 'P0001'; end if;
  if extract(epoch from p_start)::int % (s.slot_minutes * 60) <> 0 then raise exception 'Horário inválido.' using errcode = 'P0001'; end if;
  if (extract(epoch from p_start)::int / 60 + p_minutes) >= 24 * 60 then raise exception 'A reserva precisa terminar até 23h59.' using errcode = 'P0001'; end if;
  v_end := p_start + make_interval(mins => p_minutes);

  -- Precisa caber inteiro numa faixa de funcionamento do dia.
  -- Em minutos (evita a virada da meia-noite: 22h + 2h = 24h, não 00h).
  for r in select * from jsonb_array_elements(coalesce(s.hours -> extract(dow from p_date)::int::text, '[]'::jsonb)) loop
    if extract(epoch from p_start)::int / 60 >= split_part(r ->> 0, ':', 1)::int * 60 + split_part(r ->> 0, ':', 2)::int
       and extract(epoch from p_start)::int / 60 + p_minutes <= split_part(r ->> 1, ':', 1)::int * 60 + split_part(r ->> 1, ':', 2)::int then
      v_ok := true;
    end if;
  end loop;
  if not v_ok then raise exception 'A Arena não abre nesse horário.' using errcode = 'P0001'; end if;

  perform public.arena_expire_holds();

  -- Evita que um número segure vários horários sem pagar.
  if (select count(*) from public.arena_bookings b join public.arena_clients c on c.id = b.client_id
       where b.source = 'site' and b.status = 'ativa' and b.payment_status = 'pendente' and b.receipt_path is null
         and regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') = v_phone) >= 2 then
    raise exception 'Você já tem reservas aguardando pagamento. Pague ou aguarde elas expirarem.' using errcode = 'P0001';
  end if;

  select id into v_court from public.arena_courts where active order by position limit 1;
  select id into v_client from public.arena_clients where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = v_phone order by created_at limit 1;
  if v_client is null then
    insert into public.arena_clients (name, phone, notes) values (v_name, v_phone, 'Cadastrado pelo site de reservas.') returning id into v_client;
  end if;

  begin
    insert into public.arena_bookings (court_id, client_id, date, start_time, end_time, kind, price, source, public_token, hold_until, notes)
    values (v_court, v_client, p_date, p_start, v_end, 'avulso', round(s.price_avulso * p_minutes / 60.0, 2), 'site', v_token,
            now() + make_interval(mins => s.hold_minutes), 'Reservado pelo site por ' || v_name || '.');
  exception when sqlstate 'P0001' then
    raise exception 'Esse horário acabou de ser reservado. Escolha outro.' using errcode = 'P0001';
  end;
  return v_token;
end $$;

-- Página de pagamento/acompanhamento da reserva.
create or replace function public.arena_public_booking(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'date', b.date, 'start', to_char(b.start_time, 'HH24:MI'), 'end', to_char(b.end_time, 'HH24:MI'),
    'price', b.price, 'name', split_part(c.name, ' ', 1),
    'state', case
      when b.status = 'cancelada' then 'cancelada'
      when b.payment_status in ('pago','isento') then 'confirmada'
      when b.receipt_path is not null then 'conferindo'
      when b.hold_until < now() then 'expirada'
      else 'aguardando' end,
    'hold_until', b.hold_until, 'number', abs(hashtext(b.id::text)::bigint) % 100000,
    'pix', jsonb_build_object('key', s.pix_key, 'type', s.pix_key_type, 'holder', s.pix_holder, 'bank', s.pix_bank),
    'whatsapp', s.whatsapp, 'address', s.address, 'arena', s.name
  )
  from public.arena_bookings b
  left join public.arena_clients c on c.id = b.client_id
  cross join public.arena_settings s
  where b.public_token = p_token and b.source = 'site' and s.id = 1;
$$;

-- Token ainda pode receber comprovante?
create or replace function public.arena_token_open(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.arena_bookings where public_token = p_token and source = 'site' and status = 'ativa'
                   and payment_status = 'pendente' and (hold_until is null or hold_until > now() or receipt_path is not null));
$$;

create or replace function public.arena_public_receipt(p_token text, p_path text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.arena_token_open(p_token) then raise exception 'Essa reserva não aceita mais comprovante. Chame a Arena no WhatsApp.' using errcode = 'P0001'; end if;
  if p_path is null or p_path not like 'arena/' || p_token || '/%' then raise exception 'Arquivo inválido.' using errcode = 'P0001'; end if;
  update public.arena_bookings set receipt_path = p_path, receipt_at = now(), hold_until = null
   where public_token = p_token;
  return true;
end $$;

-- Comprovantes da Arena ficam em comprovantes/arena/<token>/...
drop policy if exists "cliente da arena envia comprovante" on storage.objects;
create policy "cliente da arena envia comprovante" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = 'arena' and public.arena_token_open((storage.foldername(name))[2]));
drop policy if exists "equipe da arena lê comprovantes" on storage.objects;
create policy "equipe da arena lê comprovantes" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = 'arena' and public.has_system('arena'));

revoke all on function public.arena_public_info() from public;
revoke all on function public.arena_public_busy(date, date) from public;
revoke all on function public.arena_public_book(date, time, int, text, text) from public;
revoke all on function public.arena_public_booking(text) from public;
revoke all on function public.arena_public_receipt(text, text) from public;
revoke all on function public.arena_token_open(text) from public;
grant execute on function public.arena_public_info() to anon, authenticated;
grant execute on function public.arena_public_busy(date, date) to anon, authenticated;
grant execute on function public.arena_public_book(date, time, int, text, text) to anon, authenticated;
grant execute on function public.arena_public_booking(text) to anon, authenticated;
grant execute on function public.arena_public_receipt(text, text) to anon, authenticated;
grant execute on function public.arena_token_open(text) to anon, authenticated;
