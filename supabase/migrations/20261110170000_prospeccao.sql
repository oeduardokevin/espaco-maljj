-- Lista de prospecção (ligações para espaços de festas), compartilhada por quem tem o código de acesso.
-- Nenhuma leitura/gravação direta: tudo passa pelas funções abaixo, que conferem o código.
create table if not exists public.prospect_leads (
  id text primary key,
  n int not null,
  nome text not null,
  bairro text,
  cidade text not null,
  telefone text not null,
  avaliacoes int not null default 0,
  maps text,
  indicado boolean not null default false,
  contatado boolean not null default false,
  status text not null default '',
  nota text not null default '',
  por text,
  em timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.prospect_leads enable row level security;
revoke all on public.prospect_leads from anon, authenticated;

create table if not exists public.prospect_access (
  id int primary key default 1 check (id = 1),
  code_hash text not null
);
alter table public.prospect_access enable row level security;
revoke all on public.prospect_access from anon, authenticated;

create or replace function public._prospect_ok(p_code text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.prospect_access
                 where code_hash = encode(extensions.digest(convert_to(coalesce(p_code,''), 'utf8'), 'sha256'), 'hex'));
$$;
revoke all on function public._prospect_ok(text) from public, anon, authenticated;

create or replace function public.prospect_list(p_code text) returns setof public.prospect_leads
language plpgsql security definer set search_path = public as $$
begin
  if not public._prospect_ok(p_code) then
    perform pg_sleep(1);
    raise exception 'codigo_invalido' using errcode = '28000';
  end if;
  return query select * from public.prospect_leads order by n;
end $$;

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
    por = case when p_patch ? 'por' then left(p_patch->>'por', 40) else por end,
    em = case when p_patch ? 'em' then (p_patch->>'em')::timestamptz else em end,
    atualizado_em = now()
  where id = p_id
  returning * into r;
  return r;
end $$;

revoke all on function public.prospect_list(text), public.prospect_update(text, text, jsonb) from public;
grant execute on function public.prospect_list(text), public.prospect_update(text, text, jsonb) to anon, authenticated;
