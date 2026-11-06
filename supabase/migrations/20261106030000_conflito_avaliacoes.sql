-- 1) "Manter esta reserva": resolve um conflito de data em um passo.
-- 2) Avaliações do Google: nota, quantidade e link guardados nas configurações,
--    mostrados no site e usados para pedir avaliação depois da festa.

create or replace function public.resolve_conflict(p_keep uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  k public.reservations;
  who text;
  n integer;
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  select * into k from public.reservations where id = p_keep for update;
  if not found then raise exception 'Reserva não encontrada.'; end if;
  if k.status = 'cancelada' then raise exception 'Esta reserva está cancelada; reative-a antes.'; end if;
  select name into who from public.clients where id = k.client_id;

  with alvo as (
    select r.id from public.reservations r
     where r.id <> k.id and r.status <> 'cancelada'
       and r.event_date <= coalesce(k.event_date_end, k.event_date)
       and coalesce(r.event_date_end, r.event_date) >= k.event_date
     for update
  )
  update public.reservations r
     set status = 'cancelada', cancelled_at = now(),
         cancel_reason = 'Conflito de data: ficou a reserva de ' || coalesce(who, 'outra cliente') || '.'
    from alvo where r.id = alvo.id;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.resolve_conflict(uuid) from public, anon;
grant execute on function public.resolve_conflict(uuid) to authenticated;

alter table public.settings
  add column if not exists google_place_id text,
  add column if not exists google_rating numeric(2,1) check (google_rating is null or google_rating between 1 and 5),
  add column if not exists google_reviews integer check (google_reviews is null or google_reviews >= 0),
  add column if not exists google_reviews_at date;

-- Valores do perfil do Google em 05/11/2026 (5,0 com 83 avaliações).
update public.settings
   set google_place_id = coalesce(google_place_id, 'ChIJnQkogsmPpgARQ6GuoWhajww'),
       google_rating = coalesce(google_rating, 5.0),
       google_reviews = coalesce(google_reviews, 83),
       google_reviews_at = coalesce(google_reviews_at, date '2026-11-05')
 where id = 1;

alter table public.reservations add column if not exists review_requested_at timestamptz;

create or replace function public.public_booking_info()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'price_weekday', s.price_weekday, 'price_weekend', s.price_weekend,
    'addon_gas', s.addon_gas, 'addon_fliperama', s.addon_fliperama,
    'package_natal', s.package_natal, 'package_ano_novo', s.package_ano_novo,
    'deposit_percent', s.deposit_percent, 'hold_hours', s.hold_hours,
    'capacity', s.capacity, 'time_slots', s.time_slots,
    'google', case when s.google_place_id is null then null else
      jsonb_build_object('place_id', s.google_place_id, 'rating', s.google_rating, 'count', s.google_reviews) end
  ) from public.settings s where s.id = 1;
$function$;

-- Link do contrato: depois da festa, a cliente vê o convite para avaliar no Google.
create or replace function public.public_get_contract(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
    'capacity', s.capacity,
    'google', case when s.google_place_id is null then null else
      jsonb_build_object('place_id', s.google_place_id, 'rating', s.google_rating, 'count', s.google_reviews) end
  );
end;
$function$;
