-- Ajustes apontados pelo verificador de segurança do Supabase.
alter function public.phone_key(text) set search_path = public;
alter function public.first_name_key(text) set search_path = public;
revoke all on function public.tg_reservation_sync_contract() from public, anon, authenticated;
