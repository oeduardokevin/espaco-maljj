-- Etapa 7: financeiro (despesas com anexo e leitura por IA, outras entradas) e prazo do restante.

-- Prazo do restante: 7 dias antes do evento (decidido em 05/11/2026).
update public.settings set remaining_due_days = 7 where id = 1 and remaining_due_days is null;

-- Despesas: forma de pagamento, anexo (nota/recibo) e origem (manual ou IA).
alter table public.expenses
  add column if not exists method          text check (method in ('pix', 'dinheiro', 'cartao', 'boleto', 'transferencia', 'outro')),
  add column if not exists attachment_path text,
  add column if not exists source          text not null default 'manual' check (source in ('manual', 'ia')),
  add column if not exists ai_data         jsonb,
  add column if not exists updated_at      timestamptz not null default now();
create index if not exists expenses_date_idx on public.expenses (date);

-- Outras entradas (o que não é pagamento de reserva: venda de algo, reembolso, aporte…).
create table if not exists public.incomes (
  id               uuid primary key default gen_random_uuid(),
  description      text not null,
  amount           numeric(10, 2) not null check (amount > 0),
  date             date not null default current_date,
  method           text check (method in ('pix', 'dinheiro', 'cartao', 'boleto', 'transferencia', 'outro')),
  attachment_path  text,
  source           text not null default 'manual' check (source in ('manual', 'ia')),
  ai_data          jsonb,
  notes            text,
  created_by       uuid references auth.users (id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists incomes_date_idx on public.incomes (date);
alter table public.incomes enable row level security;
create policy equipe on public.incomes for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.incomes from anon;

alter table public.expenses alter column created_by set default auth.uid();
create index if not exists payments_paid_at_idx on public.payments (paid_at);

-- Anexos do financeiro (notas, recibos, extratos): só a equipe.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('financeiro', 'financeiro', false, 15728640,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

create policy "equipe lê financeiro" on storage.objects for select to authenticated
  using (bucket_id = 'financeiro' and public.is_staff());
create policy "equipe envia financeiro" on storage.objects for insert to authenticated
  with check (bucket_id = 'financeiro' and public.is_staff());
create policy "equipe apaga financeiro" on storage.objects for delete to authenticated
  using (bucket_id = 'financeiro' and public.is_staff());
