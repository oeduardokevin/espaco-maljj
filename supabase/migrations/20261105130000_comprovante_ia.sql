-- Etapa 5: leitura do comprovante por IA (OpenAI, pela Edge Function ler-comprovante).

alter table public.receipts
  add column if not exists ai_status text
    check (ai_status is null or ai_status in ('lendo', 'confere', 'divergente', 'ilegivel', 'erro')),
  add column if not exists ai_amount numeric(10,2),
  add column if not exists ai_paid_at timestamptz,
  add column if not exists ai_e2e text,
  add column if not exists ai_notes text[],
  add column if not exists ai_checked_at timestamptz;

create index if not exists receipts_ai_e2e_idx on public.receipts (ai_e2e) where ai_e2e is not null;

-- Confirmar o sinal sozinho quando a IA conferir tudo (desligado por padrão).
alter table public.settings add column if not exists receipt_auto_confirm boolean not null default false;

-- Agora devolve o id do comprovante para a página pedir a leitura.
create or replace function public.public_register_receipt(p_token text, p_path text, p_mime text, p_size int)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  ct public.contracts;
  v_id uuid;
begin
  select * into ct from public.contracts where token = p_token;
  if not found or ct.status = 'cancelado' then raise exception 'Contrato não encontrado.'; end if;
  if split_part(p_path, '/', 1) <> p_token then raise exception 'Arquivo inválido.'; end if;
  if (select count(*) from public.receipts where contract_id = ct.id) >= 10 then raise exception 'Limite de envios atingido.'; end if;
  insert into public.receipts (reservation_id, contract_id, path, mime, size, source)
  values (ct.reservation_id, ct.id, p_path, p_mime, p_size, 'cliente')
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
revoke all on function public.public_register_receipt(text, text, text, int) from public;
grant execute on function public.public_register_receipt(text, text, text, int) to anon, authenticated;
