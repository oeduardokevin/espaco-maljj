-- Correção: a visão reservation_overview foi criada antes das colunas hold_until (prazo da pré-reserva)
-- e deposit_method (sinal em Pix ou dinheiro). O painel pede essas colunas e recebia erro 400,
-- deixando Dashboard, Agenda, Clientes e Financeiro sem datas. Recria a visão com as duas colunas no fim.
create or replace view public.reservation_overview with (security_invoker = true) as
select r.id, r.client_id, r.event_date, r.event_date_end, r.kind, r.time_slot, r.addon_gas, r.addon_fliperama,
       r.base_value, r.addons_value, r.total_value, r.deposit_percent, r.status, r.payment_status,
       r.remaining_due_date, r.source, r.import_data, r.notes, r.cancelled_at, r.cancel_reason, r.created_by,
       r.created_at, r.updated_at,
       c.name as client_name, c.phone as client_phone, c.email as client_email, c.cpf as client_cpf,
       coalesce(p.paid_total, 0)::numeric(10, 2) as paid_total,
       (case when r.total_value is null then null
             else greatest(r.total_value - coalesce(p.paid_total, 0), 0) end)::numeric(10, 2) as remaining,
       (select count(*) from public.reservations o
         where o.id <> r.id and o.status <> 'cancelada' and r.status <> 'cancelada'
           and o.event_date <= coalesce(r.event_date_end, r.event_date)
           and coalesce(o.event_date_end, o.event_date) >= r.event_date)::int as conflicts,
       r.hold_until,
       r.deposit_method
  from public.reservations r
  join public.clients c on c.id = r.client_id
  left join (select reservation_id, sum(amount) as paid_total from public.payments group by reservation_id) p
         on p.reservation_id = r.id;
