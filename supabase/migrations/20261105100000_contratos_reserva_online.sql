-- ============================================================================
-- Espaço Maljj — etapa 4: contrato do modelo, assinatura com rubrica,
-- reserva online (pré-reserva com prazo), comprovantes do sinal.
--
-- O contrato é montado AQUI no banco a partir do modelo ativo, assim o texto
-- que o cliente assina, o do painel e o do PDF são sempre o mesmo.
-- O site público só fala com o banco por funções (RPC) que validam tudo e
-- nunca devolvem dados de outros clientes.
-- ============================================================================

create extension if not exists pg_cron;

-- ─── Ajustes em configurações e reservas ────────────────────────────────────
alter table public.settings
  add column if not exists hold_hours int not null default 24;   -- prazo da pré-reserva para pagar o sinal

alter table public.reservations
  add column if not exists hold_until timestamptz;               -- até quando a pré-reserva segura a data

-- ─── Formatação (pt-BR) ─────────────────────────────────────────────────────
create or replace function public.fmt_brl(v numeric)
returns text language sql immutable set search_path = public as $$
  select case when v is null then 'a definir'
    else 'R$ ' || translate(to_char(v, 'FM999,999,990.00'), ',.', '.,') end;
$$;

create or replace function public.fmt_data_extenso(d date)
returns text language sql immutable set search_path = public as $$
  select extract(day from d)::int || ' de ' ||
         (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from d)::int]
         || ' de ' || extract(year from d)::int;
$$;

create or replace function public.fmt_horario(slot text)
returns text language sql immutable set search_path = public as $$
  select case when slot is null or slot = '' then 'a definir'
    else replace(split_part(slot, '-', 1), ':00', 'h') || ' às ' || replace(split_part(slot, '-', 2), ':00', 'h') end;
$$;

create or replace function public.fmt_cpf(c text)
returns text language sql immutable set search_path = public as $$
  select case when c ~ '^\d{11}$'
    then substr(c,1,3)||'.'||substr(c,4,3)||'.'||substr(c,7,3)||'-'||substr(c,10,2) else coalesce(c, '') end;
$$;

create or replace function public.fmt_phone(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when p ~ '^\d{11}$' then '('||substr(p,1,2)||') '||substr(p,3,5)||'-'||substr(p,8,4)
    when p ~ '^\d{10}$' then '('||substr(p,1,2)||') '||substr(p,3,4)||'-'||substr(p,7,4)
    else coalesce(p, '') end;
$$;

-- CPF com dígitos verificadores
create or replace function public.cpf_valido(c text)
returns boolean language plpgsql immutable set search_path = public as $$
declare d int[]; s int; v int; i int;
begin
  if c is null or c !~ '^\d{11}$' or c ~ '^(\d)\1{10}$' then return false; end if;
  select array_agg(x::int) into d from regexp_split_to_table(c, '') x;
  s := 0; for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
  v := (s * 10) % 11 % 10; if v <> d[10] then return false; end if;
  s := 0; for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
  v := (s * 10) % 11 % 10; return v = d[11];
end;
$$;

-- ─── Preço (fonte única para site e painel) ─────────────────────────────────
create or replace function public.calc_price(p_date date, p_kind text, p_gas boolean, p_fliperama boolean)
returns table (base_value numeric, addons_value numeric, total_value numeric)
language plpgsql stable security definer set search_path = public as $$
declare s public.settings; b numeric; a numeric;
begin
  select * into s from public.settings where id = 1;
  if p_kind = 'natal' then b := s.package_natal;
  elsif p_kind = 'ano_novo' then b := s.package_ano_novo;
  elsif extract(isodow from p_date) in (6, 7)
     or exists (select 1 from public.holidays h where h.date = p_date and h.active) then b := s.price_weekend;
  else b := s.price_weekday;
  end if;
  a := (case when p_gas then s.addon_gas else 0 end) + (case when p_fliperama then s.addon_fliperama else 0 end);
  return query select b, a, case when b is null then null else b + a end;
end;
$$;

-- ─── Modelos de contrato ────────────────────────────────────────────────────
create table if not exists public.contract_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  body        text not null,          -- texto com {{VARIAVEIS}}; "## " = cláusula, "# " = título, "- " = item
  active      boolean not null default false,
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists contract_templates_one_active on public.contract_templates (active) where active;
create trigger contract_templates_updated_at before update on public.contract_templates
  for each row execute function public.tg_set_updated_at();

-- ─── Contratos ──────────────────────────────────────────────────────────────
create sequence if not exists public.contract_number_seq start 1;

create table if not exists public.contracts (
  id                 uuid primary key default gen_random_uuid(),
  number             int not null default nextval('public.contract_number_seq') unique,
  reservation_id     uuid not null references public.reservations (id) on delete restrict,
  template_id        uuid references public.contract_templates (id),
  token              text not null unique,
  body               text not null,
  status             text not null default 'aguardando_assinatura'
                     check (status in ('aguardando_assinatura', 'assinado', 'cancelado')),
  signed_at          timestamptz,
  signer_name        text,
  signer_cpf         text,
  signature_png      text,          -- rubrica (data URL PNG)
  signer_ip          text,
  signer_user_agent  text,
  viewed_at          timestamptz,
  created_by         uuid references auth.users (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists contracts_one_open_per_reservation
  on public.contracts (reservation_id) where status <> 'cancelado';
create trigger contracts_updated_at before update on public.contracts
  for each row execute function public.tg_set_updated_at();

-- ─── Comprovantes enviados (aguardam conferência; a IA entra na etapa 5) ────
create table if not exists public.receipts (
  id              uuid primary key default gen_random_uuid(),
  reservation_id  uuid not null references public.reservations (id) on delete restrict,
  contract_id     uuid references public.contracts (id),
  path            text not null,
  mime            text,
  size            int,
  source          text not null default 'cliente' check (source in ('cliente', 'painel')),
  status          text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado')),
  ai_data         jsonb,
  note            text,
  payment_id      uuid references public.payments (id),
  reviewed_by     uuid references auth.users (id),
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists receipts_reservation_idx on public.receipts (reservation_id);
create index if not exists receipts_pending_idx on public.receipts (status) where status = 'pendente';

-- ─── Montagem do contrato ───────────────────────────────────────────────────
create or replace function public.render_contract(p_reservation uuid, p_number int default null)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  r public.reservations; c public.clients; s public.settings; t text; dep numeric; rest numeric;
  addr text; datas text; prazo text; v jsonb; k text;
begin
  select * into r from public.reservations where id = p_reservation;
  if not found then raise exception 'Reserva não encontrada'; end if;
  select * into c from public.clients where id = r.client_id;
  select * into s from public.settings where id = 1;
  select body into t from public.contract_templates where active limit 1;
  if t is null then raise exception 'Nenhum modelo de contrato ativo'; end if;

  dep  := case when r.total_value is null then null else round(r.total_value * r.deposit_percent / 100, 2) end;
  rest := case when r.total_value is null then null else r.total_value - dep end;
  addr := coalesce(nullif(concat_ws(', ',
            nullif(trim(concat_ws(' ', c.street, c.number)), ''), nullif(c.complement, ''),
            nullif(c.district, ''), nullif(concat_ws('/', nullif(c.city, ''), nullif(c.state, '')), ''),
            case when c.cep is not null then 'CEP ' || substr(c.cep,1,5) || '-' || substr(c.cep,6) end), ''), c.address_raw, 'não informado');
  datas := case
    when r.event_date_end is not null then
      extract(day from r.event_date)::int || ' e ' || public.fmt_data_extenso(r.event_date_end)
      || case r.kind when 'natal' then ' (Pacote de Natal)' when 'ano_novo' then ' (Pacote de Ano Novo)' else '' end
    else public.fmt_data_extenso(r.event_date) end;
  prazo := case
    when r.remaining_due_date is not null then public.fmt_data_extenso(r.remaining_due_date)
    when s.remaining_due_days is not null then public.fmt_data_extenso(r.event_date - s.remaining_due_days)
    else 'a data combinada com a LOCADORA' end;

  v := jsonb_build_object(
    'NUMERO_CONTRATO', coalesce(lpad(p_number::text, 4, '0'), '—'),
    'NOME_CLIENTE', c.name,
    'CPF_CLIENTE', public.fmt_cpf(c.cpf),
    'TELEFONE_CLIENTE', public.fmt_phone(c.phone),
    'EMAIL_CLIENTE', coalesce(c.email, 'não informado'),
    'ENDERECO_CLIENTE', addr,
    'DATA_EVENTO', datas,
    'HORARIO_EVENTO', public.fmt_horario(r.time_slot),
    'CAPACIDADE', s.capacity::text,
    'PRECO_SEMANA', public.fmt_brl(s.price_weekday),
    'PRECO_FIM_DE_SEMANA', public.fmt_brl(s.price_weekend),
    'PRECO_GAS', public.fmt_brl(s.addon_gas),
    'PRECO_FLIPERAMA', public.fmt_brl(s.addon_fliperama),
    'GAS', case when r.addon_gas then 'Sim' else 'Não' end,
    'FLIPERAMA', case when r.addon_fliperama then 'Sim' else 'Não' end,
    'VALOR_LOCACAO', public.fmt_brl(r.base_value),
    'VALOR_ADICIONAIS', public.fmt_brl(r.addons_value),
    'VALOR_TOTAL', public.fmt_brl(r.total_value),
    'PERCENTUAL_SINAL', rtrim(rtrim(replace(to_char(r.deposit_percent, 'FM990.00'), '.', ','), '0'), ',') || '%',
    'VALOR_SINAL', public.fmt_brl(dep),
    'VALOR_RESTANTE', public.fmt_brl(rest),
    'PRAZO_RESTANTE', prazo,
    'PIX_CHAVE', s.pix_key,
    'PIX_TITULAR', s.pix_holder,
    'PIX_BANCO', s.pix_bank,
    'DATA_ASSINATURA', public.fmt_data_extenso((now() at time zone 'America/Sao_Paulo')::date)
  );
  for k in select jsonb_object_keys(v) loop
    t := replace(t, '{{' || k || '}}', v ->> k);
  end loop;
  return t;
end;
$$;

-- Gera (ou atualiza, se ainda não assinado) o contrato da reserva. Interna: sem acesso externo.
create or replace function public._make_contract(p_reservation uuid)
returns public.contracts
language plpgsql security definer set search_path = public, extensions as $$
declare ct public.contracts; tpl uuid; n int;
begin
  select id into tpl from public.contract_templates where active limit 1;
  if tpl is null then raise exception 'Nenhum modelo de contrato ativo.'; end if;
  select * into ct from public.contracts where reservation_id = p_reservation and status <> 'cancelado';
  if ct.id is not null then
    if ct.status = 'aguardando_assinatura' then
      update public.contracts set body = public.render_contract(p_reservation, ct.number), template_id = tpl
       where id = ct.id returning * into ct;
    end if;
    return ct;
  end if;
  n := nextval('public.contract_number_seq');
  insert into public.contracts (number, reservation_id, template_id, token, body, created_by)
  values (n, p_reservation, tpl,
          translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', '-_'),
          public.render_contract(p_reservation, n), auth.uid())
  returning * into ct;
  return ct;
end;
$$;

-- Versão do painel (só equipe).
create or replace function public.create_contract(p_reservation uuid)
returns public.contracts
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'sem permissão'; end if;
  return public._make_contract(p_reservation);
end;
$$;

-- Reserva editada → contrato ainda não assinado acompanha. Cancelada → contrato cancelado.
create or replace function public.tg_reservation_sync_contract()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    update public.contracts set status = 'cancelado' where reservation_id = new.id and status = 'aguardando_assinatura';
  elsif row(new.event_date, new.event_date_end, new.time_slot, new.addon_gas, new.addon_fliperama, new.total_value, new.base_value, new.client_id, new.remaining_due_date)
        is distinct from
        row(old.event_date, old.event_date_end, old.time_slot, old.addon_gas, old.addon_fliperama, old.total_value, old.base_value, old.client_id, old.remaining_due_date) then
    update public.contracts c set body = public.render_contract(new.id, c.number)
     where c.reservation_id = new.id and c.status = 'aguardando_assinatura';
  end if;
  return null;
end;
$$;
create trigger reservations_sync_contract after update on public.reservations
  for each row execute function public.tg_reservation_sync_contract();

-- ─── Pagamento do sinal confirma a pré-reserva ──────────────────────────────
create or replace function public.recalc_payment_status(p_reservation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record; paid numeric; dep numeric;
begin
  select * into r from public.reservations where id = p_reservation;
  if not found then return; end if;
  select coalesce(sum(amount), 0) into paid from public.payments where reservation_id = p_reservation;
  dep := case when r.total_value is null then null else round(r.total_value * r.deposit_percent / 100, 2) end;

  update public.reservations set
    payment_status = case
      when paid = 0 then (case when r.source = 'importacao' and r.payment_status = 'nao_informado' then 'nao_informado' else 'pendente' end)
      when r.total_value is not null and paid >= r.total_value then 'pago'
      when dep is not null and paid >= dep then 'sinal_pago'
      when r.total_value is null then 'sinal_pago'
      else 'pendente' end,
    status = case
      when r.status = 'pre_reserva' and paid > 0 and (dep is null or paid >= dep) then 'reservada'
      else r.status end,
    hold_until = case
      when r.status = 'pre_reserva' and paid > 0 and (dep is null or paid >= dep) then null
      else r.hold_until end
  where id = p_reservation;
end;
$$;

-- Pré-reserva vencida sem sinal e sem comprovante para conferir → libera a data.
create or replace function public.expire_pre_reservations()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.reservations r
     set status = 'cancelada', cancelled_at = now(), cancel_reason = 'Prazo para pagar o sinal expirou'
   where r.status = 'pre_reserva' and r.hold_until is not null and r.hold_until < now()
     and not exists (select 1 from public.payments p where p.reservation_id = r.id)
     and not exists (select 1 from public.receipts x where x.reservation_id = r.id and x.status = 'pendente');
  get diagnostics n = row_count;
  return n;
end;
$$;

select cron.schedule('maljj-expira-pre-reservas', '*/15 * * * *', $$select public.expire_pre_reservations();$$);

-- ============================================================================
-- RPC públicas (site): reserva online e contrato por link
-- ============================================================================

-- Datas ocupadas + preço do dia, para o calendário do site (sem dados pessoais).
create or replace function public.public_booking_info()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'price_weekday', s.price_weekday, 'price_weekend', s.price_weekend,
    'addon_gas', s.addon_gas, 'addon_fliperama', s.addon_fliperama,
    'package_natal', s.package_natal, 'package_ano_novo', s.package_ano_novo,
    'deposit_percent', s.deposit_percent, 'hold_hours', s.hold_hours,
    'capacity', s.capacity, 'time_slots', s.time_slots
  ) from public.settings s where s.id = 1;
$$;

create or replace function public.public_create_reservation(p jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s public.settings; d date; kind text; d_end date; slot text; gas boolean; flip boolean;
  v_cpf text; v_phone text; v_email text; v_name text; v_cep text; cl uuid; pr record; res public.reservations;
  ct public.contracts; x date;
begin
  select * into s from public.settings where id = 1;
  d     := (p ->> 'date')::date;
  kind  := coalesce(p ->> 'kind', 'diaria');
  slot  := p ->> 'time_slot';
  gas   := coalesce((p ->> 'addon_gas')::boolean, false);
  flip  := coalesce((p ->> 'addon_fliperama')::boolean, false);
  v_name  := trim(regexp_replace(coalesce(p #>> '{client,name}', ''), '\s+', ' ', 'g'));
  v_cpf   := regexp_replace(coalesce(p #>> '{client,cpf}', ''), '\D', '', 'g');
  v_phone := regexp_replace(coalesce(p #>> '{client,phone}', ''), '\D', '', 'g');
  v_email := lower(trim(coalesce(p #>> '{client,email}', '')));
  v_cep   := nullif(regexp_replace(coalesce(p #>> '{client,cep}', ''), '\D', '', 'g'), '');

  -- validações
  if d is null or d < (now() at time zone 'America/Sao_Paulo')::date + 1 then raise exception 'Escolha uma data a partir de amanhã.'; end if;
  if d > (now() at time zone 'America/Sao_Paulo')::date + 800 then raise exception 'Data muito distante.'; end if;
  if kind not in ('diaria', 'natal', 'ano_novo') then raise exception 'Tipo de reserva inválido.'; end if;
  if kind = 'natal' and to_char(d, 'MM-DD') <> '12-24' then raise exception 'O pacote de Natal começa em 24/12.'; end if;
  if kind = 'ano_novo' and to_char(d, 'MM-DD') <> '12-31' then raise exception 'O pacote de Ano Novo começa em 31/12.'; end if;
  if kind = 'diaria' and to_char(d, 'MM-DD') in ('12-24', '12-25', '12-31', '01-01') then
    raise exception 'Essa data faz parte de um pacote de fim de ano.';
  end if;
  if kind = 'diaria' and (slot is null or not (s.time_slots ? slot)) then raise exception 'Escolha um dos horários.'; end if;
  if kind <> 'diaria' then slot := null; end if;
  if length(v_name) < 5 or position(' ' in v_name) = 0 then raise exception 'Informe o nome completo.'; end if;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido.'; end if;
  if length(v_phone) not in (10, 11) then raise exception 'Telefone inválido.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
  if v_cep is not null and length(v_cep) <> 8 then raise exception 'CEP inválido.'; end if;

  d_end := case when kind = 'diaria' then null else d + 1 end;
  x := d;
  while x <= coalesce(d_end, d) loop
    if public.date_is_busy(x) then raise exception 'Essa data acabou de ser reservada. Escolha outra.'; end if;
    x := x + 1;
  end loop;

  -- trava contra abuso: no máximo 2 pré-reservas abertas por CPF
  if (select count(*) from public.reservations r join public.clients c on c.id = r.client_id
       where c.cpf = v_cpf and r.status = 'pre_reserva') >= 2 then
    raise exception 'Você já tem pré-reservas aguardando o sinal. Fale com a gente pelo WhatsApp.';
  end if;

  select * into pr from public.calc_price(d, kind, gas, flip);
  if pr.total_value is null then raise exception 'Valor do pacote ainda não definido. Fale com a gente pelo WhatsApp.'; end if;

  -- cliente: novo, ou existente pelo CPF (só completa campos vazios — o site não sobrescreve cadastro)
  select id into cl from public.clients c where c.cpf = v_cpf;
  if cl is null then
    insert into public.clients (name, cpf, phone, email, cep, street, number, complement, district, city, state, source)
    values (v_name, v_cpf, v_phone, v_email, v_cep,
            nullif(trim(p #>> '{client,street}'), ''), nullif(trim(p #>> '{client,number}'), ''),
            nullif(trim(p #>> '{client,complement}'), ''), nullif(trim(p #>> '{client,district}'), ''),
            nullif(trim(p #>> '{client,city}'), ''), nullif(upper(trim(p #>> '{client,state}')), ''), 'site')
    returning id into cl;
  else
    update public.clients c set
      phone      = coalesce(c.phone, v_phone),
      email      = coalesce(c.email, v_email),
      cep        = coalesce(c.cep, v_cep),
      street     = coalesce(c.street, nullif(trim(p #>> '{client,street}'), '')),
      number     = coalesce(c.number, nullif(trim(p #>> '{client,number}'), '')),
      complement = coalesce(c.complement, nullif(trim(p #>> '{client,complement}'), '')),
      district   = coalesce(c.district, nullif(trim(p #>> '{client,district}'), '')),
      city       = coalesce(c.city, nullif(trim(p #>> '{client,city}'), '')),
      state      = coalesce(c.state, nullif(upper(trim(p #>> '{client,state}')), ''))
    where c.id = cl;
  end if;

  insert into public.reservations
    (client_id, event_date, event_date_end, kind, time_slot, addon_gas, addon_fliperama,
     base_value, addons_value, total_value, deposit_percent, status, payment_status, source, hold_until)
  values (cl, d, d_end, kind, slot, gas, flip, pr.base_value, pr.addons_value, pr.total_value,
          s.deposit_percent, 'pre_reserva', 'pendente', 'site', now() + make_interval(hours => s.hold_hours))
  returning * into res;

  ct := public._make_contract(res.id);
  return jsonb_build_object('token', ct.token);
end;
$$;

-- Contrato pelo link (o token é o único acesso).
create or replace function public.public_get_contract(p_token text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare ct public.contracts; r public.reservations; c public.clients; s public.settings; paid numeric; rec int;
begin
  select * into ct from public.contracts where token = p_token;
  if not found then return null; end if;
  select * into r from public.reservations where id = ct.reservation_id;
  select * into c from public.clients where id = r.client_id;
  select * into s from public.settings where id = 1;
  select coalesce(sum(amount), 0) into paid from public.payments where reservation_id = r.id;
  select count(*) into rec from public.receipts where reservation_id = r.id and status = 'pendente';
  if ct.viewed_at is null then update public.contracts set viewed_at = now() where id = ct.id; end if;

  return jsonb_build_object(
    'number', ct.number, 'status', ct.status, 'body', ct.body,
    'signed_at', ct.signed_at, 'signer_name', ct.signer_name, 'signature_png', ct.signature_png, 'signer_ip', ct.signer_ip,
    'client_name', c.name, 'client_cpf', public.fmt_cpf(c.cpf),
    'reservation', jsonb_build_object(
      'event_date', r.event_date, 'event_date_end', r.event_date_end, 'kind', r.kind, 'time_slot', r.time_slot,
      'addon_gas', r.addon_gas, 'addon_fliperama', r.addon_fliperama,
      'total_value', r.total_value, 'deposit_percent', r.deposit_percent,
      'deposit_value', case when r.total_value is null then null else round(r.total_value * r.deposit_percent / 100, 2) end,
      'status', r.status, 'payment_status', r.payment_status, 'hold_until', r.hold_until,
      'paid_total', paid, 'receipts_pending', rec),
    'pix', jsonb_build_object('key', s.pix_key, 'holder', s.pix_holder, 'bank', s.pix_bank)
  );
end;
$$;

-- Assinatura com rubrica. IP e navegador vêm dos cabeçalhos da requisição (não do cliente).
create or replace function public.public_sign_contract(p_token text, p_signer_name text, p_signature_png text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare ct public.contracts; r public.reservations; h json; ip text;
begin
  select * into ct from public.contracts where token = p_token for update;
  if not found then raise exception 'Contrato não encontrado.'; end if;
  if ct.status = 'assinado' then raise exception 'Este contrato já foi assinado.'; end if;
  if ct.status = 'cancelado' then raise exception 'Este contrato foi cancelado.'; end if;
  select * into r from public.reservations where id = ct.reservation_id;
  if r.status = 'cancelada' then raise exception 'Esta reserva foi cancelada.'; end if;
  if length(trim(coalesce(p_signer_name, ''))) < 5 then raise exception 'Informe seu nome completo.'; end if;
  if coalesce(p_signature_png, '') !~ '^data:image/png;base64,' or length(p_signature_png) > 400000 then
    raise exception 'Faça sua rubrica no quadro.';
  end if;

  h := nullif(current_setting('request.headers', true), '')::json;
  ip := coalesce(split_part(h ->> 'x-forwarded-for', ',', 1), h ->> 'cf-connecting-ip', h ->> 'x-real-ip');

  update public.contracts set
    status = 'assinado', signed_at = now(), signer_name = trim(p_signer_name),
    signer_cpf = (select cpf from public.clients where id = r.client_id),
    signature_png = p_signature_png, signer_ip = nullif(trim(ip), ''), signer_user_agent = left(h ->> 'user-agent', 400)
  where id = ct.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Registra o comprovante enviado (arquivo já subiu para o bucket "comprovantes/<token>/...").
create or replace function public.public_register_receipt(p_token text, p_path text, p_mime text, p_size int)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare ct public.contracts;
begin
  select * into ct from public.contracts where token = p_token;
  if not found or ct.status = 'cancelado' then raise exception 'Contrato não encontrado.'; end if;
  if split_part(p_path, '/', 1) <> p_token then raise exception 'Arquivo inválido.'; end if;
  if (select count(*) from public.receipts where contract_id = ct.id) >= 10 then raise exception 'Limite de envios atingido.'; end if;
  insert into public.receipts (reservation_id, contract_id, path, mime, size, source)
  values (ct.reservation_id, ct.id, p_path, p_mime, p_size, 'cliente');
  return jsonb_build_object('ok', true);
end;
$$;

-- Link de contrato aberto (pode receber comprovante)?
create or replace function public.contract_token_open(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.contracts where token = p_token and status <> 'cancelado');
$$;

-- ─── Storage ────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

create policy "cliente envia comprovante pelo link" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'comprovantes' and public.contract_token_open((storage.foldername(name))[1]));
create policy "equipe lê comprovantes" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.is_staff());
create policy "equipe envia comprovantes" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.is_staff());

-- ─── RLS ────────────────────────────────────────────────────────────────────
alter table public.contract_templates enable row level security;
alter table public.contracts          enable row level security;
alter table public.receipts           enable row level security;
create policy "equipe" on public.contract_templates for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.contracts          for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "equipe" on public.receipts           for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- ─── Permissões ─────────────────────────────────────────────────────────────
revoke all on public.contract_templates, public.contracts, public.receipts from anon;
revoke all on function public._make_contract(uuid) from public, anon, authenticated;
revoke all on function public.expire_pre_reservations() from public, anon, authenticated;
revoke all on function public.create_contract(uuid) from public, anon;
revoke all on function public.render_contract(uuid, int) from public, anon;
revoke all on function public.calc_price(date, text, boolean, boolean) from public, anon;
grant execute on function public.create_contract(uuid) to authenticated;
grant execute on function public.render_contract(uuid, int) to authenticated;
grant execute on function public.calc_price(date, text, boolean, boolean) to authenticated;

revoke all on function public.public_booking_info() from public;
revoke all on function public.public_create_reservation(jsonb) from public;
revoke all on function public.public_get_contract(text) from public;
revoke all on function public.public_sign_contract(text, text, text) from public;
revoke all on function public.public_register_receipt(text, text, text, int) from public;
revoke all on function public.contract_token_open(text) from public;
grant execute on function public.public_booking_info() to anon, authenticated;
grant execute on function public.public_create_reservation(jsonb) to anon, authenticated;
grant execute on function public.public_get_contract(text) to anon, authenticated;
grant execute on function public.public_sign_contract(text, text, text) to anon, authenticated;
grant execute on function public.public_register_receipt(text, text, text, int) to anon, authenticated;
grant execute on function public.contract_token_open(text) to anon, authenticated;
