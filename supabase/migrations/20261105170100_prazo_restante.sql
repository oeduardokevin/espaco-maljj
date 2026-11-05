-- Prazo do restante: quando a reserva não tem data própria, vale "evento − dias de Configurações" (7).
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
    'pix', jsonb_build_object('key', s.pix_key, 'holder', s.pix_holder, 'bank', s.pix_bank),
    'capacity', s.capacity
  );
end;
$function$;
