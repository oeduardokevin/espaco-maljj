-- Arena Maljj — etapa 4: financeiro (data do recebimento das reservas e despesas da Arena).

alter table public.arena_bookings add column if not exists paid_at date;

-- Guarda o dia em que a reserva foi paga (para o caixa do dia/mês).
create or replace function public.tg_arena_booking_paid_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.payment_status in ('pago','parcial') then
    if tg_op = 'INSERT' or old.payment_status is distinct from new.payment_status or new.paid_amount is distinct from old.paid_amount then
      new.paid_at := current_date;
    end if;
  else
    new.paid_at := null;
  end if;
  return new;
end $$;
create trigger arena_bookings_paid_at before insert or update of payment_status, paid_amount
  on public.arena_bookings for each row execute function public.tg_arena_booking_paid_at();

create table if not exists public.arena_expenses (
  id uuid primary key default gen_random_uuid(),
  date date not null default current_date,
  description text not null,
  category text not null default 'Outros',
  amount numeric(10,2) not null check (amount > 0),
  payment_method text check (payment_method in ('pix','dinheiro','cartao','boleto')),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists arena_expenses_date_idx on public.arena_expenses (date);
alter table public.arena_expenses enable row level security;
create policy arena_expenses_rw on public.arena_expenses for all to authenticated
  using (public.has_system('arena')) with check (public.has_system('arena'));
