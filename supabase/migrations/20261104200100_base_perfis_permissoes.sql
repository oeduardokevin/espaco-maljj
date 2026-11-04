-- Permissões da base: anônimo não vê nada; equipe só lê perfis e edita o próprio nome.
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;
revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
revoke all on function public.mark_password_changed(text) from public, anon;
grant execute on function public.mark_password_changed(text) to authenticated;
