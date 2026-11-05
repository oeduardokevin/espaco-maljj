-- Varredura de segurança (06/11/2026)
-- 1) Reserva pelo site: não deixa alguém "assumir" o cadastro de outra pessoa
--    sabendo só o CPF (ou só telefone + primeiro nome), e limita rajadas de
--    pré-reservas automáticas que travariam a agenda.
-- 2) render_contract só roda por dentro do banco (gera o texto com CPF/endereço).
-- 3) Perfil: cada um só pode trocar o próprio nome (não o cargo).
-- 4) Políticas de RLS com auth.uid() avaliado uma vez por consulta.
-- 5) Índices para chaves estrangeiras usadas no dia a dia.

create or replace function public.public_create_reservation(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  s public.settings; d date; kind text; d_end date; slot text; gas boolean; flip boolean;
  v_cpf text; v_phone text; v_email text; v_name text; v_cep text; cl uuid; pr record; res public.reservations;
  ct public.contracts; x date; old public.clients; strong boolean := false;
begin
  select * into s from public.settings where id = 1;
  d     := (p ->> 'date')::date;
  kind  := coalesce(p ->> 'kind', 'diaria');
  slot  := p ->> 'time_slot';
  gas   := coalesce((p ->> 'addon_gas')::boolean, false);
  flip  := coalesce((p ->> 'addon_fliperama')::boolean, false);
  v_name  := trim(regexp_replace(coalesce(p #>> '{client,name}', ''), '\s+', ' ', 'g'));
  v_cpf   := regexp_replace(coalesce(p #>> '{client,cpf}', ''), '\D', '', 'g');
  v_phone := regexp_replace(coalesce(p #>> '{client,phone}', ''), '\D', '', 'g');
  v_email := lower(trim(coalesce(p #>> '{client,email}', '')));
  v_cep   := nullif(regexp_replace(coalesce(p #>> '{client,cep}', ''), '\D', '', 'g'), '');

  if d is null or d < (now() at time zone 'America/Sao_Paulo')::date + 1 then raise exception 'Escolha uma data a partir de amanhã.'; end if;
  if d > (now() at time zone 'America/Sao_Paulo')::date + 800 then raise exception 'Data muito distante.'; end if;
  if kind not in ('diaria', 'natal', 'ano_novo') then raise exception 'Tipo de reserva inválido.'; end if;
  if kind = 'natal' and to_char(d, 'MM-DD') <> '12-24' then raise exception 'O pacote de Natal começa em 24/12.'; end if;
  if kind = 'ano_novo' and to_char(d, 'MM-DD') <> '12-31' then raise exception 'O pacote de Ano Novo começa em 31/12.'; end if;
  if kind = 'diaria' and to_char(d, 'MM-DD') in ('12-24', '12-25', '12-31', '01-01') then
    raise exception 'Essa data faz parte de um pacote de fim de ano.';
  end if;
  if kind = 'diaria' and (slot is null or not (s.time_slots ? slot)) then raise exception 'Escolha um dos horários.'; end if;
  if kind <> 'diaria' then slot := null; end if;
  if length(v_name) < 5 or position(' ' in v_name) = 0 or length(v_name) > 120 then raise exception 'Informe o nome completo.'; end if;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido.'; end if;
  if length(v_phone) not in (10, 11) then raise exception 'Telefone inválido.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120 then raise exception 'E-mail inválido.'; end if;
  if v_cep is not null and length(v_cep) <> 8 then raise exception 'CEP inválido.'; end if;

  -- Freio contra robôs: muitas pré-reservas pelo site em pouco tempo.
  if (select count(*) from public.reservations r
       where r.source = 'site' and r.created_at > now() - interval '1 hour') >= 8 then
    raise exception 'Recebemos muitas reservas agora. Tente de novo em alguns minutos ou fale com a gente pelo WhatsApp.';
  end if;

  d_end := case when kind = 'diaria' then null else d + 1 end;
  x := d;
  while x <= coalesce(d_end, d) loop
    if public.date_is_busy(x) then raise exception 'Essa data acabou de ser reservada. Escolha outra.'; end if;
    x := x + 1;
  end loop;

  cl := public.match_client(v_cpf, v_phone, v_email, v_name);

  -- Só aproveita um cadastro existente quando os dados batem de verdade.
  if cl is not null then
    select * into old from public.clients where id = cl;
    if old.cpf is not null and old.cpf <> v_cpf then
      cl := null;  -- outra pessoa com telefone/e-mail parecido: cadastro novo
    elsif old.cpf = v_cpf then
      strong := public.phone_key(old.phone) = public.phone_key(v_phone) or lower(coalesce(old.email, '')) = v_email;
      if not strong then
        raise exception 'Já existe um cadastro com esse CPF e outro telefone. Fale com a gente pelo WhatsApp para confirmar seus dados.';
      end if;
    end if;
  end if;

  if cl is not null and (select count(*) from public.reservations r where r.client_id = cl and r.status = 'pre_reserva') >= 2 then
    raise exception 'Você já tem pré-reservas aguardando o sinal. Fale com a gente pelo WhatsApp.';
  end if;

  select * into pr from public.calc_price(d, kind, gas, flip);
  if pr.total_value is null then raise exception 'Valor do pacote ainda não definido. Fale com a gente pelo WhatsApp.'; end if;

  if cl is null then
    insert into public.clients (name, cpf, phone, email, cep, street, number, complement, district, city, state, source)
    values (v_name, v_cpf, v_phone, v_email, v_cep,
            nullif(trim(p #>> '{client,street}'), ''), nullif(trim(p #>> '{client,number}'), ''),
            nullif(trim(p #>> '{client,complement}'), ''), nullif(trim(p #>> '{client,district}'), ''),
            nullif(trim(p #>> '{client,city}'), ''), nullif(upper(trim(p #>> '{client,state}')), ''), 'site')
    returning id into cl;
  elsif strong then
    -- CPF + telefone/e-mail conferem: pode atualizar contato e endereço.
    update public.clients c set
      name       = case when position(' ' in trim(c.name)) = 0 then v_name else c.name end,
      phone      = v_phone,
      email      = v_email,
      cep        = coalesce(v_cep, c.cep),
      street     = case when v_cep is not null then nullif(trim(p #>> '{client,street}'), '') else c.street end,
      number     = case when v_cep is not null then nullif(trim(p #>> '{client,number}'), '') else c.number end,
      complement = case when v_cep is not null then nullif(trim(p #>> '{client,complement}'), '') else c.complement end,
      district   = case when v_cep is not null then nullif(trim(p #>> '{client,district}'), '') else c.district end,
      city       = case when v_cep is not null then nullif(trim(p #>> '{client,city}'), '') else c.city end,
      state      = case when v_cep is not null then nullif(upper(trim(p #>> '{client,state}')), '') else c.state end
    where c.id = cl;
  else
    -- Achou pelo telefone/e-mail + nome num cadastro antigo sem CPF:
    -- só completa o que está vazio, nunca troca o que já existe.
    update public.clients c set
      name       = case when position(' ' in trim(c.name)) = 0 then v_name else c.name end,
      cpf        = coalesce(c.cpf, v_cpf),
      phone      = coalesce(nullif(c.phone, ''), v_phone),
      email      = coalesce(nullif(c.email, ''), v_email),
      cep        = coalesce(c.cep, v_cep),
      street     = coalesce(c.street, nullif(trim(p #>> '{client,street}'), '')),
      number     = coalesce(c.number, nullif(trim(p #>> '{client,number}'), '')),
      complement = coalesce(c.complement, nullif(trim(p #>> '{client,complement}'), '')),
      district   = coalesce(c.district, nullif(trim(p #>> '{client,district}'), '')),
      city       = coalesce(c.city, nullif(trim(p #>> '{client,city}'), '')),
      state      = coalesce(c.state, nullif(upper(trim(p #>> '{client,state}')), ''))
    where c.id = cl;
  end if;

  insert into public.reservations
    (client_id, event_date, event_date_end, kind, time_slot, addon_gas, addon_fliperama,
     base_value, addons_value, total_value, deposit_percent, status, payment_status, source, hold_until)
  values (cl, d, d_end, kind, slot, gas, flip, pr.base_value, pr.addons_value, pr.total_value,
          s.deposit_percent, 'pre_reserva', 'pendente', 'site', now() + make_interval(hours => s.hold_hours))
  returning * into res;

  ct := public._make_contract(res.id);
  return jsonb_build_object('token', ct.token);
end;
$function$;

-- 2) Texto do contrato (tem CPF e endereço) só é montado por dentro do banco.
revoke execute on function public.render_contract(uuid, integer) from public, anon, authenticated;

-- 3) Perfil: só o nome pode ser trocado pela própria pessoa.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- 4) RLS: auth.uid() avaliado uma vez por consulta (mais rápido).
alter policy "cada um edita o próprio perfil" on public.profiles
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter policy "cada um vê seus aparelhos" on public.push_subscriptions
  using (user_id = (select auth.uid()) and public.is_staff());
alter policy "cada um cadastra seus aparelhos" on public.push_subscriptions
  with check (user_id = (select auth.uid()) and public.is_staff());
alter policy "cada um atualiza seus aparelhos" on public.push_subscriptions
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "cada um remove seus aparelhos" on public.push_subscriptions
  using (user_id = (select auth.uid()));

-- 5) Índices de apoio.
create index if not exists notifications_reservation_idx on public.notifications (reservation_id);
create index if not exists receipts_contract_idx on public.receipts (contract_id);
create index if not exists receipts_payment_idx on public.receipts (payment_id);
create index if not exists expenses_category_idx on public.expenses (category_id);
create index if not exists contracts_template_idx on public.contracts (template_id);
