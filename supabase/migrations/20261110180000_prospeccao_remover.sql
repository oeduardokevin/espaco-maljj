-- Remover contato da lista de prospecção (some da lista, mas pode ser restaurado).
alter table public.prospect_leads add column if not exists removido boolean not null default false;

create or replace function public.prospect_update(p_code text, p_id text, p_patch jsonb) returns public.prospect_leads
language plpgsql security definer set search_path = public as $$
declare r public.prospect_leads;
begin
  if not public._prospect_ok(p_code) then
    perform pg_sleep(1);
    raise exception 'codigo_invalido' using errcode = '28000';
  end if;
  update public.prospect_leads set
    contatado = coalesce((p_patch->>'contatado')::boolean, contatado),
    status = coalesce(p_patch->>'status', status),
    nota = coalesce(left(p_patch->>'nota', 500), nota),
    removido = coalesce((p_patch->>'removido')::boolean, removido),
    por = case when p_patch ? 'por' then left(p_patch->>'por', 40) else por end,
    em = case when p_patch ? 'em' then (p_patch->>'em')::timestamptz else em end,
    atualizado_em = now()
  where id = p_id
  returning * into r;
  return r;
end $$;
