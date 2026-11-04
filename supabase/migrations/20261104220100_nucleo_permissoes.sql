-- Permissões do núcleo: anônimo não lê nenhuma tabela (exceto feriados ativos)
-- e só chama get_availability; funções internas ficam só com a equipe/servidor.
revoke all on public.settings, public.clients, public.reservations, public.blocks,
              public.payments, public.expense_categories, public.expenses,
              public.reservation_overview from anon;
revoke insert, update, delete on public.holidays from anon;
grant select on public.holidays to anon;

revoke all on function public.date_is_busy(date, uuid) from public, anon;
revoke all on function public.recalc_payment_status(uuid) from public, anon, authenticated;
revoke all on function public.seed_national_holidays(int, int) from public, anon;
grant execute on function public.date_is_busy(date, uuid) to authenticated;

revoke all on function public.get_availability(date, date) from public;
grant execute on function public.get_availability(date, date) to anon, authenticated;

-- Função do "RLS automático" do Supabase e geração de feriados: só pelo servidor.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
revoke all on function public.seed_national_holidays(int, int) from authenticated;
