-- Etapa 6: Google Agenda.
-- Reservas e bloqueios vão para uma agenda "Espaço Maljj — Reservas" na conta Google conectada.
-- Fluxo: gatilhos colocam a mudança numa fila → pg_net chama a Edge Function google-sync
-- (na hora, e a cada minuto pelo pg_cron como garantia) → ela cria/atualiza/apaga o evento.

create extension if not exists pg_net with schema extensions;

-- ─── Conexão (uma só) ─────────────────────────────────────────────────────
create table if not exists public.google_connection (
  id             int primary key default 1 check (id = 1),
  email          text,
  calendar_id    text,
  refresh_token  text,
  access_token   text,
  expires_at     timestamptz,
  status         text not null default 'desconectado' check (status in ('conectado', 'desconectado', 'erro')),
  last_error     text,
  connected_at   timestamptz,
  connected_by   uuid references auth.users (id),
  last_sync_at   timestamptz,
  updated_at     timestamptz not null default now()
);
insert into public.google_connection (id) values (1) on conflict (id) do nothing;
alter table public.google_connection enable row level security;
-- Sem política: só o service role (Edge Functions) lê os tokens. A equipe usa google_status().
revoke all on public.google_connection from anon, authenticated;

-- Estado do login (proteção CSRF do OAuth)
create table if not exists public.google_oauth_states (
  state       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  return_to   text not null,
  created_at  timestamptz not null default now()
);
alter table public.google_oauth_states enable row level security;
revoke all on public.google_oauth_states from anon, authenticated;

-- ─── Fila de sincronização ────────────────────────────────────────────────
create table if not exists public.google_sync_queue (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('reserva', 'bloqueio')),
  ref_id      uuid not null,
  status      text not null default 'pendente' check (status in ('pendente', 'processando', 'feito', 'erro')),
  attempts    int not null default 0,
  last_error  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists google_sync_queue_pending_idx on public.google_sync_queue (status, created_at) where status in ('pendente', 'processando');
alter table public.google_sync_queue enable row level security;
revoke all on public.google_sync_queue from anon, authenticated;

-- Chama a função de sincronização (assíncrono, depois do commit).
create or replace function public.google_kick()
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(
    url := 'https://butcixwangycikwsilvb.supabase.co/functions/v1/google-sync',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

-- Coloca na fila (sem duplicar o que já está pendente) e acorda a sincronização.
create or replace function public.google_enqueue(p_kind text, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
declare recent boolean;
begin
  if not exists (select 1 from public.google_connection where id = 1 and status = 'conectado') then return; end if;
  if exists (select 1 from public.google_sync_queue where kind = p_kind and ref_id = p_ref and status = 'pendente') then return; end if;
  select exists (select 1 from public.google_sync_queue where status = 'pendente' and created_at > now() - interval '10 seconds') into recent;
  insert into public.google_sync_queue (kind, ref_id) values (p_kind, p_ref);
  -- Em lote (ex.: importação), só o primeiro acorda a função; ela processa todos.
  if not recent then perform public.google_kick(); end if;
end;
$$;

create or replace function public.tg_reservation_google()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.google_enqueue('reserva', old.id);
    return old;
  end if;
  if tg_op = 'INSERT' or row(new.status, new.event_date, new.event_date_end, new.time_slot, new.kind, new.client_id,
                             new.total_value, new.payment_status, new.notes, new.addon_gas, new.addon_fliperama)
                         is distinct from
                         row(old.status, old.event_date, old.event_date_end, old.time_slot, old.kind, old.client_id,
                             old.total_value, old.payment_status, old.notes, old.addon_gas, old.addon_fliperama) then
    perform public.google_enqueue('reserva', new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists reservations_google on public.reservations;
create trigger reservations_google after insert or update or delete on public.reservations
  for each row execute function public.tg_reservation_google();

create or replace function public.tg_block_google()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.google_enqueue('bloqueio', coalesce(new.id, old.id));
  return coalesce(new, old);
end;
$$;
drop trigger if exists blocks_google on public.blocks;
create trigger blocks_google after insert or update or delete on public.blocks
  for each row execute function public.tg_block_google();

-- Nome/telefone do cliente mudou → atualiza os eventos dele.
create or replace function public.tg_client_google()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if row(new.name, new.phone) is distinct from row(old.name, old.phone) then
    for r in select id from public.reservations where client_id = new.id and status <> 'cancelada'
               and coalesce(event_date_end, event_date) >= current_date - 7 loop
      perform public.google_enqueue('reserva', r.id);
    end loop;
  end if;
  return null;
end;
$$;
drop trigger if exists clients_google on public.clients;
create trigger clients_google after update on public.clients
  for each row execute function public.tg_client_google();

-- Pagamentos mudam o pago/falta do evento, mesmo quando a situação não muda.
create or replace function public.tg_payment_google()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.google_enqueue('reserva', coalesce(new.reservation_id, old.reservation_id));
  return null;
end;
$$;
drop trigger if exists payments_google on public.payments;
create trigger payments_google after insert or update or delete on public.payments
  for each row execute function public.tg_payment_google();

-- Enfileira tudo de hoje-7 dias em diante (ao conectar ou em "Sincronizar tudo").
create or replace function public.google_enqueue_all()
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  for r in select id from public.reservations
            where status <> 'cancelada' and coalesce(event_date_end, event_date) >= current_date - 7 loop
    if not exists (select 1 from public.google_sync_queue where kind = 'reserva' and ref_id = r.id and status = 'pendente') then
      insert into public.google_sync_queue (kind, ref_id) values ('reserva', r.id); n := n + 1;
    end if;
  end loop;
  for r in select id from public.blocks where date >= current_date - 7 loop
    if not exists (select 1 from public.google_sync_queue where kind = 'bloqueio' and ref_id = r.id and status = 'pendente') then
      insert into public.google_sync_queue (kind, ref_id) values ('bloqueio', r.id); n := n + 1;
    end if;
  end loop;
  perform public.google_kick();
  return n;
end;
$$;

-- Pega um lote da fila sem disputar com outra execução.
create or replace function public.google_claim(p_limit int default 40)
returns setof public.google_sync_queue language plpgsql security definer set search_path = public as $$
begin
  -- Itens "processando" há mais de 5 min (execução que caiu) voltam para a fila.
  update public.google_sync_queue set status = 'pendente'
   where status = 'processando' and updated_at < now() - interval '5 minutes';
  return query
  update public.google_sync_queue q set status = 'processando', attempts = q.attempts + 1, updated_at = now()
   where q.id in (select id from public.google_sync_queue where status = 'pendente'
                   order by created_at for update skip locked limit p_limit)
  returning q.*;
end;
$$;

-- ─── Para o painel (sem tokens) ───────────────────────────────────────────
create or replace function public.google_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.google_connection;
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  select * into g from public.google_connection where id = 1;
  return jsonb_build_object(
    'status', g.status, 'email', g.email, 'connected_at', g.connected_at, 'last_sync_at', g.last_sync_at,
    'last_error', g.last_error, 'has_calendar', g.calendar_id is not null,
    'pending', (select count(*) from public.google_sync_queue where status in ('pendente', 'processando')),
    'failed', (select count(*) from public.google_sync_queue where status = 'erro' and updated_at > now() - interval '2 days')
  );
end;
$$;

create or replace function public.google_resync()
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from public.google_connection where id = 1 and status = 'conectado') then
    raise exception 'Conecte o Google Agenda primeiro.';
  end if;
  return public.google_enqueue_all();
end;
$$;

create or replace function public.google_disconnect()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  update public.google_connection
     set status = 'desconectado', refresh_token = null, access_token = null, expires_at = null,
         last_error = null, connected_at = null, updated_at = now()
   where id = 1;
  delete from public.google_sync_queue where status in ('pendente', 'processando');
end;
$$;

revoke all on function public.google_kick() from public, anon, authenticated;
revoke all on function public.google_enqueue(text, uuid) from public, anon, authenticated;
revoke all on function public.google_enqueue_all() from public, anon, authenticated;
revoke all on function public.google_claim(int) from public, anon, authenticated;
revoke all on function public.tg_reservation_google() from public, anon, authenticated;
revoke all on function public.tg_block_google() from public, anon, authenticated;
revoke all on function public.tg_client_google() from public, anon, authenticated;
revoke all on function public.tg_payment_google() from public, anon, authenticated;
revoke all on function public.google_status() from public, anon;
revoke all on function public.google_resync() from public, anon;
revoke all on function public.google_disconnect() from public, anon;
grant execute on function public.google_status() to authenticated;
grant execute on function public.google_resync() to authenticated;
grant execute on function public.google_disconnect() to authenticated;

-- Garantia: a cada minuto, se houver fila pendente, acorda a sincronização.
create or replace function public.google_cron()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.google_sync_queue where status = 'pendente')
     and exists (select 1 from public.google_connection where id = 1 and status = 'conectado') then
    perform public.google_kick();
  end if;
  delete from public.google_sync_queue where status = 'feito' and updated_at < now() - interval '7 days';
  delete from public.google_oauth_states where created_at < now() - interval '1 hour';
end;
$$;
revoke all on function public.google_cron() from public, anon, authenticated;
select cron.schedule('maljj-google-agenda', '* * * * *', $$select public.google_cron();$$);

-- As Edge Functions usam o service role: precisam executar a fila.
grant execute on function public.google_enqueue_all() to service_role;
grant execute on function public.google_claim(int) to service_role;
