-- Apresentação do sistema (onboarding) no primeiro acesso de cada pessoa da equipe.
-- tour_done_at nulo = a apresentação aparece ao entrar no painel. A pessoa só marca a própria.

alter table public.profiles add column if not exists tour_done_at timestamptz;
comment on column public.profiles.tour_done_at is
  'Quando a pessoa terminou (ou pulou) a apresentação do sistema. Nulo = mostra no próximo acesso.';

create or replace function public.finish_tour()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v timestamptz;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  update public.profiles
     set tour_done_at = coalesce(tour_done_at, now())
   where id = auth.uid()
  returning tour_done_at into v;
  return v;
end;
$$;

revoke all on function public.finish_tour() from public, anon;
grant execute on function public.finish_tour() to authenticated;
