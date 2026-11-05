-- Etapa de cada reserva (uma cor por etapa na agenda do painel e no Google Agenda).
-- Ordem de decisão: cancelada → pré-reserva → quitado → sinal pago → assinado →
-- aguardando assinatura → importada sem pagamento informado → falta contrato.

create or replace view public.reservation_overview with (security_invoker = true) as
 select r.id,
    r.client_id,
    r.event_date,
    r.event_date_end,
    r.kind,
    r.time_slot,
    r.addon_gas,
    r.addon_fliperama,
    r.base_value,
    r.addons_value,
    r.total_value,
    r.deposit_percent,
    r.status,
    r.payment_status,
    r.remaining_due_date,
    r.source,
    r.import_data,
    r.notes,
    r.cancelled_at,
    r.cancel_reason,
    r.created_by,
    r.created_at,
    r.updated_at,
    c.name as client_name,
    c.phone as client_phone,
    c.email as client_email,
    c.cpf as client_cpf,
    coalesce(p.paid_total, 0::numeric)::numeric(10,2) as paid_total,
        case
            when r.total_value is null then null::numeric
            else greatest(r.total_value - coalesce(p.paid_total, 0::numeric), 0::numeric)
        end::numeric(10,2) as remaining,
    (( select count(*) as count
           from reservations o
          where o.id <> r.id and o.status <> 'cancelada'::text and r.status <> 'cancelada'::text
            and o.event_date <= coalesce(r.event_date_end, r.event_date)
            and coalesce(o.event_date_end, o.event_date) >= r.event_date))::integer as conflicts,
    r.hold_until,
    r.deposit_method,
    k.status as contract_status,
        case
            when r.status = 'cancelada' then 'cancelada'
            when r.status = 'pre_reserva' then 'pre_reserva'
            when r.payment_status = 'pago' then 'quitado'
            when r.payment_status = 'sinal_pago' then 'sinal_pago'
            when k.status = 'assinado' then 'assinado'
            when k.status = 'aguardando_assinatura' then 'aguardando_assinatura'
            when r.payment_status = 'nao_informado' then 'nao_informado'
            else 'sem_contrato'
        end as stage
   from reservations r
     join clients c on c.id = r.client_id
     left join ( select payments.reservation_id,
            sum(payments.amount) as paid_total
           from payments
          group by payments.reservation_id) p on p.reservation_id = r.id
     left join lateral ( select ct.status
           from contracts ct
          where ct.reservation_id = r.id and ct.status <> 'cancelado'
          order by ct.created_at desc
         limit 1) k on true;

-- Contrato gerado / assinado / cancelado também muda a cor do evento no Google.
create or replace function public.tg_contract_google()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or tg_op = 'DELETE' or new.status is distinct from old.status then
    perform public.google_enqueue('reserva', coalesce(new.reservation_id, old.reservation_id));
  end if;
  return null;
end;
$$;

revoke all on function public.tg_contract_google() from public, anon, authenticated;

create or replace trigger contracts_google
after insert or delete or update on public.contracts
for each row execute function public.tg_contract_google();
