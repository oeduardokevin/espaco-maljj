-- Forma escolhida pelo cliente para pagar o sinal no link do contrato (Pix ou dinheiro).
alter table public.reservations
  add column if not exists deposit_method text check (deposit_method is null or deposit_method in ('pix', 'dinheiro'));

-- Cliente escolhe a forma do sinal (só depois de assinar e enquanto o sinal não foi pago).
create or replace function public.public_choose_payment(p_token text, p_method text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare ct public.contracts; r public.reservations;
begin
  if p_method not in ('pix', 'dinheiro') then raise exception 'Forma de pagamento inválida.'; end if;
  select * into ct from public.contracts where token = p_token;
  if not found or ct.status = 'cancelado' then raise exception 'Contrato não encontrado.'; end if;
  if ct.status <> 'assinado' then raise exception 'Assine o contrato antes de escolher o pagamento.'; end if;
  select * into r from public.reservations where id = ct.reservation_id for update;
  if r.status = 'cancelada' then raise exception 'Esta reserva foi cancelada.'; end if;
  if r.payment_status in ('sinal_pago', 'pago') then return jsonb_build_object('ok', true); end if;
  update public.reservations set deposit_method = p_method where id = r.id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.public_choose_payment(text, text) from public;
grant execute on function public.public_choose_payment(text, text) to anon, authenticated;

-- Dados do link do contrato: inclui valores separados, prazo do restante e forma do sinal.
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
    'client_name', c.name, 'client_cpf', public.fmt_cpf(c.cpf), 'client_phone', public.fmt_phone(c.phone), 'client_email', c.email,
    'reservation', jsonb_build_object(
      'event_date', r.event_date, 'event_date_end', r.event_date_end, 'kind', r.kind, 'time_slot', r.time_slot,
      'addon_gas', r.addon_gas, 'addon_fliperama', r.addon_fliperama,
      'base_value', r.base_value, 'addons_value', r.addons_value,
      'total_value', r.total_value, 'deposit_percent', r.deposit_percent,
      'deposit_value', case when r.total_value is null then null else round(r.total_value * r.deposit_percent / 100, 2) end,
      'remaining_due_date', r.remaining_due_date, 'deposit_method', r.deposit_method,
      'status', r.status, 'payment_status', r.payment_status, 'hold_until', r.hold_until,
      'paid_total', paid, 'receipts_pending', rec),
    'pix', jsonb_build_object('key', s.pix_key, 'holder', s.pix_holder, 'bank', s.pix_bank),
    'capacity', s.capacity
  );
end;
$$;
