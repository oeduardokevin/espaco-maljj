-- Correção encontrada no teste de ponta a ponta: o gatilho que recalcula a situação
-- de pagamento rodava com a permissão de quem lançou o pagamento e chamava uma
-- função interna fechada para o painel -> "Registrar pagamento" dava erro.
-- Agora o gatilho roda com a permissão do sistema (como os demais gatilhos).
alter function public.tg_payments_recalc() security definer;
alter function public.tg_payments_recalc() set search_path = public;
revoke all on function public.tg_payments_recalc() from public, anon, authenticated;
