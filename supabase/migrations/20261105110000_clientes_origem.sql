-- Origem do cliente (como conheceu o espaço), editável na ficha do cliente.
alter table public.clients
  add column if not exists lead_source text
  check (lead_source is null or lead_source in
    ('instagram', 'whatsapp', 'indicacao', 'google', 'facebook', 'cliente_antigo', 'passou_na_frente', 'outro'));

-- Cliente editado → contratos ainda não assinados dele acompanham (nome, CPF, contato, endereço).
create or replace function public.tg_client_sync_contract()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if row(new.name, new.cpf, new.phone, new.email, new.cep, new.street, new.number, new.complement, new.district, new.city, new.state)
     is distinct from
     row(old.name, old.cpf, old.phone, old.email, old.cep, old.street, old.number, old.complement, old.district, old.city, old.state) then
    update public.contracts c set body = public.render_contract(c.reservation_id, c.number)
      from public.reservations r
     where r.id = c.reservation_id and r.client_id = new.id and c.status = 'aguardando_assinatura';
  end if;
  return null;
end;
$$;
revoke all on function public.tg_client_sync_contract() from public, anon, authenticated;
drop trigger if exists clients_sync_contract on public.clients;
create trigger clients_sync_contract after update on public.clients
  for each row execute function public.tg_client_sync_contract();
