-- Reserva pelo site: reconhece cliente que já reservou antes (CPF, telefone ou e-mail)
-- e usa o cadastro dele em vez de criar outro.

-- Telefone comparável: DDD + 8 últimos dígitos (ignora +55 e o 9 a mais).
create or replace function public.phone_key(p text)
returns text language sql immutable as $$
  select case when length(d) >= 10 then left(d, 2) || right(d, 8) end
    from (select case when length(x) > 11 and x like '55%' then substr(x, 3) else x end d
            from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') x) a) b;
$$;

-- Primeiro nome sem acento e em minúsculas.
create or replace function public.first_name_key(n text)
returns text language sql immutable as $$
  select translate(lower(split_part(trim(coalesce(n, '')), ' ', 1)),
                   'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc');
$$;

create index if not exists clients_phone_key_idx on public.clients (public.phone_key(phone));
create index if not exists clients_email_lower_idx on public.clients (lower(email));

-- Acha o cliente já cadastrado. CPF manda; sem CPF igual, aceita telefone ou e-mail
-- quando o primeiro nome também bate (ou telefone E e-mail batem juntos).
-- Assim marido e esposa que usam o mesmo número continuam separados.
create or replace function public.match_client(p_cpf text, p_phone text, p_email text, p_name text)
returns uuid language sql stable security definer set search_path = public as $$
  select id from (
    select c.id, 1 as prio, 0 as n from public.clients c where c.cpf = p_cpf
    union all
    select c.id, 2,
           (public.phone_key(c.phone) = public.phone_key(p_phone))::int + (lower(c.email) = lower(p_email))::int
      from public.clients c
     where (public.phone_key(c.phone) = public.phone_key(p_phone) or lower(c.email) = lower(p_email))
       and (public.first_name_key(c.name) = public.first_name_key(p_name)
            or (public.phone_key(c.phone) = public.phone_key(p_phone) and lower(c.email) = lower(p_email)))
  ) m
  order by prio, n desc, (select count(*) from public.reservations r where r.client_id = m.id) desc
  limit 1;
$$;
revoke all on function public.match_client(text, text, text, text) from public, anon, authenticated;

create or replace function public.public_create_reservation(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.settings; d date; kind text; d_end date; slot text; gas boolean; flip boolean;
  v_cpf text; v_phone text; v_email text; v_name text; v_cep text; cl uuid; pr record; res public.reservations;
  ct public.contracts; x date;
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
  if length(v_name) < 5 or position(' ' in v_name) = 0 then raise exception 'Informe o nome completo.'; end if;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido.'; end if;
  if length(v_phone) not in (10, 11) then raise exception 'Telefone inválido.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
  if v_cep is not null and length(v_cep) <> 8 then raise exception 'CEP inválido.'; end if;

  d_end := case when kind = 'diaria' then null else d + 1 end;
  x := d;
  while x <= coalesce(d_end, d) loop
    if public.date_is_busy(x) then raise exception 'Essa data acabou de ser reservada. Escolha outra.'; end if;
    x := x + 1;
  end loop;

  cl := public.match_client(v_cpf, v_phone, v_email, v_name);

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
  else
    -- Mesmo cliente: fica um cadastro só, com os dados mais novos que ele acabou de digitar.
    update public.clients c set
      name       = case when position(' ' in trim(c.name)) = 0 then v_name else c.name end,
      cpf        = v_cpf,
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
$$;
