-- Etapa 8: notificações (sino no painel + push no celular/computador).
-- As chaves VAPID ficam só na tabela push_config (sem acesso pela API); não vão para o git.

create table if not exists public.push_config (
  id            int primary key default 1 check (id = 1),
  vapid_public  text not null,
  vapid_private text not null,
  subject       text not null,
  created_at    timestamptz not null default now()
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

-- Aparelhos que recebem push (cada pessoa vê e apaga só os seus).
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  label       text,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz,
  fails       int not null default 0
);
alter table public.push_subscriptions enable row level security;
create policy "cada um vê seus aparelhos" on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid() and public.is_staff());
create policy "cada um cadastra seus aparelhos" on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid() and public.is_staff());
create policy "cada um atualiza seus aparelhos" on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "cada um remove seus aparelhos" on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon;

-- Avisos (iguais para toda a equipe; cada um marca como lido).
create table if not exists public.notifications (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  kind            text not null,
  title           text not null,
  body            text,
  url             text,
  reservation_id  uuid references public.reservations (id) on delete set null,
  dedupe_key      text unique,
  read_by         uuid[] not null default '{}',
  push_sent_at    timestamptz,
  push_result     jsonb
);
create index if not exists notifications_created_idx on public.notifications (created_at desc);
alter table public.notifications enable row level security;
create policy "equipe vê avisos" on public.notifications for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.notifications from anon, authenticated;

-- Sino em tempo real.
alter publication supabase_realtime add table public.notifications;

create or replace function public.notifications_mark_read(p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  update public.notifications
     set read_by = array_append(read_by, auth.uid())
   where not (auth.uid() = any (read_by))
     and (p_ids is null or id = any (p_ids));
end;
$$;
revoke all on function public.notifications_mark_read(uuid[]) from public, anon;
grant execute on function public.notifications_mark_read(uuid[]) to authenticated;

create or replace function public.push_public_key()
returns text language sql stable security definer set search_path = public as $$
  select case when public.is_staff() then (select vapid_public from public.push_config where id = 1) end;
$$;
revoke all on function public.push_public_key() from public, anon;
grant execute on function public.push_public_key() to authenticated;

-- Cria um aviso (sem repetir quando tem dedupe_key) e manda o push na hora.
create or replace function public.notify(p_kind text, p_title text, p_body text, p_url text,
                                         p_reservation uuid default null, p_dedupe text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (kind, title, body, url, reservation_id, dedupe_key)
  values (p_kind, p_title, p_body, p_url, p_reservation, p_dedupe)
  on conflict (dedupe_key) do nothing;
end;
$$;

create or replace function public.tg_notification_push()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(
    url := 'https://butcixwangycikwsilvb.supabase.co/functions/v1/notificar',
    body := jsonb_build_object('id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
  return null;
end;
$$;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.tg_notification_push();

-- "Carla Mendes · sáb 12/06" (para os textos dos avisos)
create or replace function public.res_label(p_reservation uuid)
returns text language sql stable security definer set search_path = public as $$
  select c.name || ' · ' ||
         (array['dom','seg','ter','qua','qui','sex','sáb'])[extract(dow from r.event_date)::int + 1] || ' ' ||
         to_char(r.event_date, 'DD/MM')
    from public.reservations r join public.clients c on c.id = r.client_id
   where r.id = p_reservation;
$$;

-- ─── Eventos ─────────────────────────────────────────────────────────────
create or replace function public.tg_contract_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  select * into r from public.reservations where id = new.reservation_id;
  if tg_op = 'INSERT' then
    if r.source = 'site' then
      perform public.notify('reserva_site', 'Nova pré-reserva pelo site',
        public.res_label(r.id) || coalesce(' · ' || case when r.time_slot is not null then public.fmt_horario(r.time_slot) end, '') || ' · ' || public.fmt_brl(r.total_value) ||
        '. Aguardando assinatura e sinal.', '/admin?reserva=' || r.id, r.id, 'contrato:' || new.id);
    else
      perform public.notify('contrato_criado', 'Contrato nº ' || lpad(new.number::text, 4, '0') || ' criado',
        public.res_label(r.id) || '. Envie o link para o cliente assinar.', '/admin?reserva=' || r.id, r.id, 'contrato:' || new.id);
    end if;
  elsif new.status = 'assinado' and old.status is distinct from 'assinado' then
    perform public.notify('contrato_assinado', 'Contrato assinado',
      public.res_label(r.id) || ' · contrato nº ' || lpad(new.number::text, 4, '0') || ' assinado pelo cliente.',
      '/admin?reserva=' || r.id, r.id, 'assinado:' || new.id);
  end if;
  return null;
end;
$$;
create trigger contracts_notify after insert or update of status on public.contracts
  for each row execute function public.tg_contract_notify();

create or replace function public.tg_receipt_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'cliente' then
    perform public.notify('comprovante', 'Comprovante recebido',
      public.res_label(new.reservation_id) || '. A IA está conferindo; confirme o pagamento na ficha da reserva.',
      '/admin?reserva=' || new.reservation_id, new.reservation_id, 'comprovante:' || new.id);
  end if;
  return null;
end;
$$;
create trigger receipts_notify after insert on public.receipts
  for each row execute function public.tg_receipt_notify();

create or replace function public.tg_payment_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare falta numeric;
begin
  select remaining into falta from public.reservation_overview where id = new.reservation_id;
  perform public.notify('pagamento',
    case new.kind when 'sinal' then 'Sinal confirmado: ' when 'restante' then 'Restante pago: ' else 'Pagamento confirmado: ' end
      || public.fmt_brl(new.amount),
    public.res_label(new.reservation_id) || ' · ' ||
      case when coalesce(falta, 0) <= 0 then 'tudo pago.' else 'falta ' || public.fmt_brl(falta) || '.' end,
    '/admin?reserva=' || new.reservation_id, new.reservation_id, 'pagamento:' || new.id);
  return null;
end;
$$;
create trigger payments_notify after insert on public.payments
  for each row execute function public.tg_payment_notify();

create or replace function public.tg_reservation_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.deposit_method = 'dinheiro' and old.deposit_method is distinct from 'dinheiro' then
    perform public.notify('sinal_dinheiro', 'Sinal em dinheiro',
      public.res_label(new.id) || '. O cliente escolheu pagar o sinal em dinheiro; combine pelo WhatsApp.',
      '/admin?reserva=' || new.id, new.id, 'dinheiro:' || new.id);
  end if;
  if new.status = 'cancelada' and old.status = 'pre_reserva' and new.cancel_reason like 'Prazo%' then
    perform public.notify('pre_expirada', 'Pré-reserva expirou',
      public.res_label(new.id) || '. O sinal não foi pago no prazo e a data foi liberada.',
      '/admin?reserva=' || new.id, new.id, 'expirou:' || new.id);
  end if;
  return null;
end;
$$;
create trigger reservations_notify after update of deposit_method, status on public.reservations
  for each row execute function public.tg_reservation_notify();

create or replace function public.tg_google_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'erro' and old.status is distinct from 'erro' then
    perform public.notify('google_off', 'Google Agenda desconectado',
      coalesce(new.last_error, 'A conexão caiu.') || ' Toque para reconectar.', '/admin/configuracoes?aba=google');
  elsif new.status = 'conectado' and old.status = 'erro' then
    perform public.notify('google_on', 'Google Agenda reconectado', 'As reservas voltaram a ir para o Google.', '/admin/configuracoes?aba=google');
  end if;
  return null;
end;
$$;
create trigger google_connection_notify after update of status on public.google_connection
  for each row execute function public.tg_google_notify();

-- ─── Lembretes diários às 10h (Brasília) ─────────────────────────────────
create or replace function public.notify_daily()
returns int language plpgsql security definer set search_path = public as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  dias int; r record; n int := 0;
begin
  select coalesce(remaining_due_days, 7) into dias from public.settings where id = 1;

  -- Véspera da festa
  for r in select * from public.reservation_overview
            where status = 'reservada' and event_date = hoje + 1 loop
    perform public.notify('vespera', 'Amanhã tem festa',
      public.res_label(r.id) || coalesce(' · ' || case when r.time_slot is not null then public.fmt_horario(r.time_slot) end, '') ||
      case when coalesce(r.remaining, 0) > 0 and r.payment_status <> 'nao_informado' then ' · falta receber ' || public.fmt_brl(r.remaining) else '' end || '.',
      '/admin?reserva=' || r.id, r.id, 'vespera:' || r.id || ':' || hoje);
    n := n + 1;
  end loop;

  -- Restante vence amanhã / venceu ontem
  for r in select *, coalesce(remaining_due_date, event_date - dias) as due from public.reservation_overview
            where status = 'reservada' and coalesce(remaining, 0) > 0 and payment_status in ('pendente', 'sinal_pago')
              and coalesce(remaining_due_date, event_date - dias) in (hoje + 1, hoje - 1) loop
    if r.due = hoje + 1 then
      perform public.notify('restante_vence', 'Restante vence amanhã',
        public.res_label(r.id) || ' · falta ' || public.fmt_brl(r.remaining) || '. Toque para cobrar pelo WhatsApp.',
        '/admin/financeiro?aba=receber', r.id, 'vence:' || r.id || ':' || r.due);
    else
      perform public.notify('restante_atrasado', 'Restante atrasado',
        public.res_label(r.id) || ' · venceu ontem, falta ' || public.fmt_brl(r.remaining) || '.',
        '/admin/financeiro?aba=receber', r.id, 'atrasou:' || r.id || ':' || r.due);
    end if;
    n := n + 1;
  end loop;

  delete from public.notifications where created_at < now() - interval '120 days';
  return n;
end;
$$;

revoke all on function public.notify(text, text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.notify_daily() from public, anon, authenticated;
revoke all on function public.res_label(uuid) from public, anon, authenticated;
revoke all on function public.tg_notification_push() from public, anon, authenticated;
revoke all on function public.tg_contract_notify() from public, anon, authenticated;
revoke all on function public.tg_receipt_notify() from public, anon, authenticated;
revoke all on function public.tg_payment_notify() from public, anon, authenticated;
revoke all on function public.tg_reservation_notify() from public, anon, authenticated;
revoke all on function public.tg_google_notify() from public, anon, authenticated;

-- 13h UTC = 10h em Brasília.
select cron.schedule('maljj-lembretes-10h', '0 13 * * *', $$select public.notify_daily();$$);
