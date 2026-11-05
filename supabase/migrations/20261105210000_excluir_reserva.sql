-- Excluir permanentemente uma reserva: apaga junto o contrato, os pagamentos, os comprovantes e os avisos ligados.
-- A data fica livre na agenda e o evento sai do Google Agenda (pelos gatilhos de sincronização).
-- O cliente continua cadastrado. Devolve os arquivos de comprovante para o painel apagar do Storage.
create or replace function public.delete_reservation(p_reservation uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare paths text[]; n_pay int; n_rec int; n_ct int;
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from public.reservations where id = p_reservation) then raise exception 'Reserva não encontrada.'; end if;

  select coalesce(array_agg(distinct p), '{}') into paths from (
    select path as p from public.receipts where reservation_id = p_reservation and path is not null
    union select receipt_path from public.payments where reservation_id = p_reservation and receipt_path is not null
  ) x;

  delete from public.receipts  where reservation_id = p_reservation; get diagnostics n_rec = row_count;
  delete from public.payments  where reservation_id = p_reservation; get diagnostics n_pay = row_count;
  delete from public.contracts where reservation_id = p_reservation; get diagnostics n_ct  = row_count;
  delete from public.notifications where reservation_id = p_reservation;
  delete from public.reservations where id = p_reservation;

  return jsonb_build_object('paths', to_jsonb(paths), 'contracts', n_ct, 'payments', n_pay, 'receipts', n_rec);
end;
$$;
revoke all on function public.delete_reservation(uuid) from public, anon;
grant execute on function public.delete_reservation(uuid) to authenticated;

-- A equipe pode apagar arquivos de comprovante (usado pela exclusão permanente).
create policy "equipe apaga comprovantes" on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.is_staff());
