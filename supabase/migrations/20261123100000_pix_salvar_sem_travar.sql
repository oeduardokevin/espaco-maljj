-- Trocar a chave Pix (ex.: de CPF para CNPJ) não pode falhar por causa de um contrato.
-- Ao salvar, os contratos aguardando assinatura são refeitos com a chave nova; antes, se um único
-- contrato desse erro ao ser refeito, o salvamento inteiro era recusado ("Não foi possível salvar").
-- Agora cada contrato é refeito separado: o que der erro fica como estava, e a chave é salva.

create or replace function public.tg_settings_sync_contracts()
returns trigger language plpgsql security definer set search_path = public as $$
declare ct record;
begin
  if row(new.pix_key, new.pix_key_type, new.pix_holder, new.pix_bank, new.remaining_due_days)
     is distinct from row(old.pix_key, old.pix_key_type, old.pix_holder, old.pix_bank, old.remaining_due_days) then
    for ct in select id, reservation_id, number from public.contracts where status = 'aguardando_assinatura' loop
      begin
        update public.contracts set body = public.render_contract(ct.reservation_id, ct.number) where id = ct.id;
      exception when others then
        raise warning 'Contrato % não foi atualizado com a nova chave Pix: %', ct.id, sqlerrm;
      end;
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public.tg_settings_sync_contracts() from public, anon, authenticated;
