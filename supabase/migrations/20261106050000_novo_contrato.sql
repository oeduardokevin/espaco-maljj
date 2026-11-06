-- Contrato já assinado e a reserva mudou (data, horário, valor): a equipe pode
-- gerar um novo contrato com os dados atuais. O anterior fica guardado como cancelado.
create or replace function public.reissue_contract(p_reservation uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare ct public.contracts; st text;
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  select status into st from public.reservations where id = p_reservation;
  if st is null then raise exception 'Reserva não encontrada.'; end if;
  if st = 'cancelada' then raise exception 'A reserva está cancelada.'; end if;
  update public.contracts set status = 'cancelado' where reservation_id = p_reservation and status <> 'cancelado';
  ct := public._make_contract(p_reservation);
  return ct.token;
end;
$$;
revoke all on function public.reissue_contract(uuid) from public, anon;
grant execute on function public.reissue_contract(uuid) to authenticated;
