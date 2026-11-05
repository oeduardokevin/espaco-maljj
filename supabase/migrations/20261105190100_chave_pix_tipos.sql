-- Chave Pix de qualquer tipo (CNPJ, CPF, telefone, e-mail ou aleatória).
-- O contrato passa a dizer o tipo e mostra a chave formatada; ao trocar a chave em Configurações,
-- os contratos ainda não assinados são atualizados sozinhos (os assinados ficam como foram assinados).

create or replace function public.fmt_pix(p_type text, p_key text)
returns text language sql immutable set search_path = public as $$
  select case
    when p_type = 'cnpj' and length(d) = 14 then substr(d,1,2)||'.'||substr(d,3,3)||'.'||substr(d,6,3)||'/'||substr(d,9,4)||'-'||substr(d,13,2)
    when p_type = 'cpf'  and length(d) = 11 then substr(d,1,3)||'.'||substr(d,4,3)||'.'||substr(d,7,3)||'-'||substr(d,10,2)
    when p_type = 'telefone' then public.fmt_phone(case when length(d) > 11 and d like '55%' then substr(d,3) else d end)
    else coalesce(p_key, '')
  end
  from (select regexp_replace(coalesce(p_key, ''), '\D', '', 'g') d) x;
$$;

create or replace function public.pix_tipo_label(p_type text)
returns text language sql immutable set search_path = public as $$
  select case p_type when 'cnpj' then 'CNPJ' when 'cpf' then 'CPF' when 'telefone' then 'telefone'
                     when 'email' then 'e-mail' when 'aleatoria' then 'aleatória' else 'Pix' end;
$$;

alter table public.settings add constraint settings_pix_key_type_check
  check (pix_key_type in ('cnpj', 'cpf', 'telefone', 'email', 'aleatoria'));

-- Texto do modelo ativo: deixa de dizer "chave do CNPJ … da pessoa jurídica".
update public.contract_templates
   set body = replace(body,
     'via Pix para a chave do CNPJ {{PIX_CHAVE}} da pessoa jurídica {{PIX_TITULAR}}, instituição {{PIX_BANCO}}',
     'via Pix para a chave {{PIX_TIPO}} {{PIX_CHAVE}}, em nome de {{PIX_TITULAR}}, instituição {{PIX_BANCO}}'),
       updated_at = now()
 where body like '%chave do CNPJ {{PIX_CHAVE}}%';

create or replace function public.render_contract(p_reservation uuid, p_number integer default null)
returns text language plpgsql stable security definer set search_path = public as $function$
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
    'PIX_TIPO', public.pix_tipo_label(s.pix_key_type),
    'PIX_CHAVE', public.fmt_pix(s.pix_key_type, s.pix_key),
    'PIX_TITULAR', s.pix_holder,
    'PIX_BANCO', s.pix_bank,
    'DATA_ASSINATURA', public.fmt_data_extenso((now() at time zone 'America/Sao_Paulo')::date)
  );
  for k in select jsonb_object_keys(v) loop
    t := replace(t, '{{' || k || '}}', v ->> k);
  end loop;
  return t;
end;
$function$;

-- Trocou a chave Pix, o titular ou o banco: atualiza os contratos que ainda não foram assinados.
create or replace function public.tg_settings_sync_contracts()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if row(new.pix_key, new.pix_key_type, new.pix_holder, new.pix_bank, new.remaining_due_days)
     is distinct from row(old.pix_key, old.pix_key_type, old.pix_holder, old.pix_bank, old.remaining_due_days) then
    update public.contracts c set body = public.render_contract(c.reservation_id, c.number)
     where c.status = 'aguardando_assinatura';
  end if;
  return null;
end;
$$;
revoke all on function public.tg_settings_sync_contracts() from public, anon, authenticated;
create trigger settings_sync_contracts after update on public.settings
  for each row execute function public.tg_settings_sync_contracts();

-- O cliente vê o tipo da chave (CPF, CNPJ, telefone…) na tela de pagamento.
create or replace function public.public_get_contract(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $function$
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
    'client_name', c.name, 'client_cpf', public.fmt_cpf(c.cpf), 'client_phone', public.fmt_phone(c.phone), 'client_email', c.email,
    'reservation', jsonb_build_object(
      'event_date', r.event_date, 'event_date_end', r.event_date_end, 'kind', r.kind, 'time_slot', r.time_slot,
      'addon_gas', r.addon_gas, 'addon_fliperama', r.addon_fliperama,
      'base_value', r.base_value, 'addons_value', r.addons_value,
      'total_value', r.total_value, 'deposit_percent', r.deposit_percent,
      'deposit_value', case when r.total_value is null then null else round(r.total_value * r.deposit_percent / 100, 2) end,
      'remaining_due_date', coalesce(r.remaining_due_date, r.event_date - s.remaining_due_days), 'deposit_method', r.deposit_method,
      'status', r.status, 'payment_status', r.payment_status, 'hold_until', r.hold_until,
      'paid_total', paid, 'receipts_pending', rec),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_at', p.paid_at, 'kind', p.kind, 'method', p.method)
                       order by p.paid_at, p.created_at)
        from public.payments p where p.reservation_id = r.id), '[]'::jsonb),
    'receipts', coalesce((
      select jsonb_agg(jsonb_build_object('status', x.status, 'created_at', x.created_at, 'amount', x.ai_amount)
                       order by x.created_at desc)
        from (select * from public.receipts where reservation_id = r.id and status <> 'aprovado'
              order by created_at desc limit 5) x), '[]'::jsonb),
    'pix', jsonb_build_object('key', s.pix_key, 'holder', s.pix_holder, 'bank', s.pix_bank, 'type', s.pix_key_type),
    'capacity', s.capacity
  );
end;
$function$;

-- Nova chave Pix do Espaço Maljj (informada pelo Eduardo em 05/11/2026): CPF no Banco Inter.
update public.settings
   set pix_key = '13696873624', pix_key_type = 'cpf', pix_holder = 'Maria Alice Rocha Santos', pix_bank = 'Banco Inter'
 where id = 1;
