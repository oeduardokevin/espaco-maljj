-- ============================================================================
-- Métricas do site (medição própria, sem Google Analytics)
--
-- O site público manda, em lote, o que a pessoa fez (abriu a reserva, escolheu a data,
-- viu o valor, começou a preencher, concluiu, clicou no WhatsApp...). Nada de nome,
-- telefone ou e-mail: só um código aleatório do navegador (visitante) e da visita (sessão).
-- Quem está logado no painel não é contado (o site não envia nada).
-- Só a equipe lê. Ninguém grava direto nas tabelas: só pela função track_site.
-- ============================================================================

create table if not exists public.site_sessions (
  id          uuid primary key,
  visitor_id  uuid not null,
  started_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  channel     text not null default 'Direto',   -- Instagram, Facebook, Google, WhatsApp, Direto ou o site de origem
  source      text,                               -- utm_source (ou de onde veio)
  medium      text,                               -- utm_medium (bio, stories, status...)
  campaign    text,                               -- utm_campaign
  referrer    text,                               -- só o domínio de origem
  landing     text,                               -- primeira página
  device      text,                               -- celular | computador | tablet
  in_app      text,                               -- navegador do Instagram/Facebook, se for o caso
  events      integer not null default 0
);
comment on table public.site_sessions is 'Visitas ao site público (anônimas). Cada visita termina após 30 min parada.';

create table if not exists public.site_events (
  id              bigint generated always as identity primary key,
  session_id      uuid not null references public.site_sessions (id) on delete cascade,
  visitor_id      uuid not null,
  created_at      timestamptz not null default now(),
  name            text not null,
  step            text,
  reservation_id  uuid references public.reservations (id) on delete set null,
  props           jsonb
);
comment on table public.site_events is 'O que aconteceu em cada visita: página, etapa da reserva, campo, clique no WhatsApp, reserva concluída...';

create index if not exists site_sessions_started_idx on public.site_sessions (started_at);
create index if not exists site_events_at_idx on public.site_events (created_at);
create index if not exists site_events_session_idx on public.site_events (session_id);
create index if not exists site_events_name_at_idx on public.site_events (name, created_at);
create index if not exists site_events_reservation_idx on public.site_events (reservation_id);

alter table public.site_sessions enable row level security;
alter table public.site_events enable row level security;

create policy "equipe lê visitas" on public.site_sessions for select to authenticated using (public.is_staff());
create policy "equipe lê eventos" on public.site_events for select to authenticated using (public.is_staff());

revoke all on public.site_sessions, public.site_events from anon, authenticated;
grant select on public.site_sessions, public.site_events to authenticated;

-- ─── Registro (chamado pelo site, sem login) ───────────────────────────────
create or replace function public.track_site(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sid   uuid;
  v_vid   uuid;
  v_meta  jsonb := coalesce(p->'meta', '{}'::jsonb);
  v_evs   jsonb := coalesce(p->'events', '[]'::jsonb);
  v_count integer;
  e       jsonb;
  v_name  text;
  v_props jsonb;
  v_res   uuid;
  v_token text;
begin
  begin
    v_sid := (p->>'sid')::uuid;
    v_vid := (p->>'vid')::uuid;
  exception when others then
    return;
  end;
  if v_sid is null or v_vid is null or jsonb_typeof(v_evs) <> 'array' then return; end if;
  if jsonb_array_length(v_evs) = 0 or jsonb_array_length(v_evs) > 30 or length(p::text) > 12000 then return; end if;

  insert into public.site_sessions as s (id, visitor_id, channel, source, medium, campaign, referrer, landing, device, in_app)
  values (
    v_sid, v_vid,
    coalesce(nullif(left(v_meta->>'channel', 40), ''), 'Direto'),
    nullif(left(v_meta->>'source', 60), ''),
    nullif(left(v_meta->>'medium', 60), ''),
    nullif(left(v_meta->>'campaign', 80), ''),
    nullif(left(v_meta->>'referrer', 120), ''),
    nullif(left(v_meta->>'landing', 120), ''),
    nullif(left(v_meta->>'device', 20), ''),
    nullif(left(v_meta->>'in_app', 20), '')
  )
  on conflict (id) do update set last_seen = now()
  returning s.events into v_count;

  if v_count > 600 then return; end if;   -- visita anormal (robô): para de gravar

  for e in select * from jsonb_array_elements(v_evs) loop
    v_name := e->>'n';
    continue when v_name is null or v_name not in (
      'pagina', 'cta_reservar', 'whatsapp', 'etapa', 'data', 'incluso', 'mapa', 'campo', 'pacote',
      'reserva', 'contrato_aberto', 'contrato_assinado', 'pagamento', 'comprovante'
    );
    v_props := case when jsonb_typeof(e->'p') = 'object' then e->'p' else '{}'::jsonb end;
    v_res := null;
    -- O link do contrato é secreto: só serve para achar a reserva e não é guardado.
    v_token := v_props->>'token';
    if v_token is not null then
      select c.reservation_id into v_res from public.contracts c where c.token = v_token limit 1;
      v_props := v_props - 'token';
    end if;
    -- Só guarda campos curtos e simples.
    if length(v_props::text) > 600 then v_props := '{}'::jsonb; end if;

    insert into public.site_events (session_id, visitor_id, name, step, reservation_id, props)
    values (v_sid, v_vid, v_name, nullif(left(e->>'s', 40), ''), v_res, nullif(v_props, '{}'::jsonb));
  end loop;

  update public.site_sessions set events = events + jsonb_array_length(v_evs), last_seen = now() where id = v_sid;
end;
$$;

revoke all on function public.track_site(jsonb) from public;
grant execute on function public.track_site(jsonb) to anon, authenticated;

-- ─── Leitura para o painel ─────────────────────────────────────────────────
create or replace function public.site_metrics(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  out jsonb;
begin
  if not public.is_staff() then
    raise exception 'sem permissão';
  end if;

  with
  ev as (
    select e.*, s.channel, s.campaign, s.medium, s.device
    from public.site_events e
    join public.site_sessions s on s.id = e.session_id
    where e.created_at >= p_from and e.created_at < p_to
  ),
  ses as (
    select distinct on (s.id) s.*
    from public.site_sessions s
    join ev on ev.session_id = s.id
  ),
  -- reservas concluídas pelo site no período (ligadas à visita)
  res as (
    select distinct on (ev.reservation_id) ev.reservation_id, ev.channel, ev.session_id, r.total_value, r.status
    from ev
    join public.reservations r on r.id = ev.reservation_id
    where ev.name = 'reserva'
    order by ev.reservation_id, ev.created_at
  ),
  vis as (
    select
      count(distinct visitor_id)                                                         as visitantes,
      count(distinct session_id)                                                         as visitas,
      count(distinct visitor_id) filter (where name = 'pagina' and step = 'reservar')    as abriram_reserva,
      count(distinct visitor_id) filter (where name = 'data')                            as escolheram_data,
      count(distinct visitor_id) filter (where name = 'etapa' and step = 'espaco')       as viram_espaco,
      count(distinct visitor_id) filter (where name = 'etapa' and step = 'valor')        as viram_valor,
      count(distinct visitor_id) filter (where name = 'campo')                           as comecaram_dados,
      count(distinct visitor_id) filter (where name = 'reserva')                         as concluiram,
      count(*)                   filter (where name = 'whatsapp')                        as cliques_whatsapp,
      count(distinct visitor_id) filter (where name = 'whatsapp')                        as pessoas_whatsapp,
      count(distinct visitor_id) filter (where name = 'incluso')                         as viram_incluso,
      count(distinct visitor_id) filter (where name = 'mapa')                            as viram_mapa,
      count(distinct coalesce(reservation_id::text, session_id::text)) filter (where name = 'contrato_assinado') as contratos_assinados,
      count(distinct coalesce(reservation_id::text, session_id::text)) filter (where name = 'comprovante')       as comprovantes
    from ev
  )
  select jsonb_build_object(
    'kpis', (select to_jsonb(vis) from vis),
    'reservas_valor', (select coalesce(sum(total_value) filter (where status <> 'cancelada'), 0) from res),
    'canais', coalesce((
      select jsonb_agg(c order by c.visitas desc)
      from (
        select
          s.channel as canal,
          count(*) as visitas,
          count(distinct s.visitor_id) as visitantes,
          (select count(*) from res where res.channel = s.channel) as reservas,
          (select coalesce(sum(total_value) filter (where status <> 'cancelada'), 0) from res where res.channel = s.channel) as receita,
          coalesce((
            select jsonb_agg(x order by x.visitas desc)
            from (
              select coalesce(s2.campaign, s2.medium) as nome, count(*) as visitas
              from ses s2
              where s2.channel = s.channel and coalesce(s2.campaign, s2.medium) is not null
              group by 1
            ) x
          ), '[]'::jsonb) as campanhas
        from ses s
        group by s.channel
      ) c
    ), '[]'::jsonb),
    'campos', coalesce((
      select jsonb_agg(jsonb_build_object('campo', f, 'visitas', n))
      from (
        select props->>'f' as f, count(distinct session_id) as n
        from ev where name = 'campo' and props ? 'f'
        group by 1
      ) z
    ), '[]'::jsonb),
    'hesitacao', coalesce((
      select jsonb_agg(jsonb_build_object('tela', tela, 'visitas', visitas, 'voltaram', voltaram, 'media', media))
      from (
        select tela,
               count(*) as visitas,
               count(*) filter (where n > 1) as voltaram,
               round(avg(n)::numeric, 1) as media
        from (
          select case when name = 'etapa' then step else name end as tela, session_id, count(*) as n
          from ev
          where (name = 'etapa' and step in ('agenda', 'evento', 'espaco', 'valor', 'dados', 'revisao')) or name in ('incluso', 'mapa')
          group by 1, 2
        ) y
        group by tela
      ) w
    ), '[]'::jsonb),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object('dia', dia, 'visitantes', v, 'reservas', r) order by dia)
      from (
        select (created_at at time zone 'America/Sao_Paulo')::date as dia,
               count(distinct visitor_id) as v,
               count(distinct reservation_id) filter (where name = 'reserva') as r
        from ev group by 1
      ) d
    ), '[]'::jsonb),
    'aparelhos', coalesce((
      select jsonb_agg(jsonb_build_object('aparelho', coalesce(device, 'outro'), 'visitas', n) order by n desc)
      from (select device, count(*) as n from ses group by 1) a
    ), '[]'::jsonb),
    'no_app', coalesce((
      select jsonb_agg(jsonb_build_object('app', in_app, 'visitas', n) order by n desc)
      from (select in_app, count(*) as n from ses where in_app is not null group by 1) a
    ), '[]'::jsonb)
  ) into out;

  return out;
end;
$$;

revoke all on function public.site_metrics(timestamptz, timestamptz) from public, anon;
grant execute on function public.site_metrics(timestamptz, timestamptz) to authenticated;

-- ─── Limpeza: guarda 13 meses ──────────────────────────────────────────────
create or replace function public.site_metrics_cleanup()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.site_sessions where last_seen < now() - interval '13 months';
$$;
revoke all on function public.site_metrics_cleanup() from public, anon, authenticated;

select cron.schedule('maljj-metricas-limpeza', '30 7 * * *', $$select public.site_metrics_cleanup()$$);
