-- Etapa 7: backup automático (toda semana) no Storage privado e no Google Drive da conta conectada.

alter table public.google_connection
  add column if not exists scopes          text,
  add column if not exists drive_folder_id text;

create table if not exists public.backups (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  trigger          text not null check (trigger in ('auto', 'manual')),
  status           text not null default 'rodando' check (status in ('rodando', 'ok', 'parcial', 'erro')),
  storage_prefix   text,
  drive_folder_url text,
  files            jsonb not null default '[]'::jsonb,
  counts           jsonb,
  error            text,
  created_by       uuid references auth.users (id)
);
alter table public.backups enable row level security;
create policy "equipe vê backups" on public.backups for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.backups from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('backups', 'backups', false, 52428800)
on conflict (id) do nothing;
create policy "equipe lê backups" on storage.objects for select to authenticated
  using (bucket_id = 'backups' and public.is_staff());

-- Status do Google para o painel: agora diz também se o Drive (backup) está liberado.
create or replace function public.google_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.google_connection;
begin
  if not public.is_staff() then raise exception 'Sem permissão.'; end if;
  select * into g from public.google_connection where id = 1;
  return jsonb_build_object(
    'status', g.status, 'email', g.email, 'connected_at', g.connected_at, 'last_sync_at', g.last_sync_at,
    'last_error', g.last_error, 'has_calendar', g.calendar_id is not null,
    'drive', coalesce(g.scopes, '') like '%drive.file%',
    'pending', (select count(*) from public.google_sync_queue where status in ('pendente', 'processando')),
    'failed', (select count(*) from public.google_sync_queue where status = 'erro' and updated_at > now() - interval '2 days')
  );
end;
$$;

-- Toda semana, domingo às 3h (Brasília): a função só roda se o último backup automático tiver mais de 6 dias.
create or replace function public.backup_kick()
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(
    url := 'https://butcixwangycikwsilvb.supabase.co/functions/v1/backup',
    body := '{"auto": true}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;
revoke all on function public.backup_kick() from public, anon, authenticated;
select cron.schedule('maljj-backup-semanal', '0 6 * * 0', $$select public.backup_kick();$$);
