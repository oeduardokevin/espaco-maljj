"""
Gera o SQL de importação das reservas a partir do JSON lido do PDF.

Regras combinadas com o cliente (04/11/2026):
  - "Manutenção"  -> bloqueio da data com motivo "Manutenção".
  - Linha com o CPF da proprietária em 02/12/2026 ("Jessica") -> fica de fora.
  - "Aprovado"    -> reserva confirmada, pagamento "não informado".
  - "Pendente"    -> reserva confirmada, pagamento "pendente".
  - Mesma pessoa (CPF) pedindo a mesma data várias vezes -> uma reserva só.
  - 24+25/12 e 31/12+01/01 da mesma pessoa -> um pacote (Natal / Ano Novo).
  - Valor = tabela (dia de semana ou fim de semana/feriado). Pacote: a definir.
  - Datas com clientes diferentes entram todas e aparecem como conflito.

Uso:  python ler_pdf.py reservas.pdf            (gera rows.json)
      python gerar_sql.py rows.json saida/      (gera 1-clientes, 2-reservas, 3-bloqueios .sql)
Os .sql e o rows.json contêm dados pessoais: NÃO versionar (a pasta saida/ está no .gitignore).
"""
import json, re, sys
from collections import defaultdict
from datetime import date, timedelta

OWNER_CPF = "10601183606"
PARTICLES = {"de", "da", "do", "dos", "das", "e"}

rows = json.load(open(sys.argv[1], encoding="utf-8"))

def digits(s): return re.sub(r"\D", "", s or "")
def iso(d):
    dd, mm, yy = d.split("/"); return f"{yy}-{mm}-{dd}"
def nice_name(n):
    n = re.sub(r"\s+", " ", n).strip()
    if n.isupper() or n.islower():
        n = " ".join(w if (i and w.lower() in PARTICLES) else w[:1].upper() + w[1:] for i, w in enumerate(n.lower().split()))
        n = " ".join(w.lower() if (i and w.lower() in PARTICLES) else w for i, w in enumerate(n.split()))
    return n

blocks, keep = [], []
for r in rows:
    if r["Nome"].strip().lower().startswith("manuten"):
        blocks.append(iso(r["Data"])); continue
    if digits(r["Documento"]) == OWNER_CPF:
        continue  # linha da própria dona (ex.: 02/12/2026) — fora, a pedido
    keep.append(r)

# clientes por CPF: nome mais completo, contato mais recente/completo
clients = {}
for r in keep:
    c = digits(r["Documento"])
    cur = clients.setdefault(c, {"cpf": c, "name": "", "phone": "", "email": "", "address_raw": ""})
    name = nice_name(r["Nome"])
    if len(name) > len(cur["name"]): cur["name"] = name
    ph = digits(r["Telefone"])
    if len(ph) >= 10: cur["phone"] = ph
    em = r["Email"].strip().lower()
    if "@" in em: cur["email"] = em
    ad = re.sub(r"\s+", " ", r["Endereço"]).strip()
    if len(ad) > len(cur["address_raw"]): cur["address_raw"] = ad

# reservas por (data, CPF)
res = {}
for r in keep:
    key = (iso(r["Data"]), digits(r["Documento"]))
    cur = res.setdefault(key, {"date": key[0], "cpf": key[1], "approved": False, "rows": []})
    cur["approved"] |= r["Status"] == "Aprovado"
    cur["rows"].append({k: r[k] for k in ("Data", "Nome", "Documento", "Telefone", "Email", "Endereço", "Status")})

# pacotes Natal / Ano Novo (mesmo CPF nos dois dias)
final = []
used = set()
for (d, c), v in sorted(res.items()):
    if (d, c) in used: continue
    y, m, dd = map(int, d.split("-"))
    nxt = (date(y, m, dd) + timedelta(days=1)).isoformat()
    kind = None
    if (m, dd) == (12, 24) and (nxt, c) in res: kind = "natal"
    if (m, dd) == (12, 31) and (nxt, c) in res: kind = "ano_novo"
    if kind:
        other = res[(nxt, c)]; used.add((nxt, c))
        final.append({**v, "kind": kind, "end": nxt, "approved": v["approved"] or other["approved"], "rows": v["rows"] + other["rows"]})
    else:
        final.append({**v, "kind": "diaria", "end": None})

payload = {
    "clients": [[c["cpf"], c["name"], c["phone"], c["email"], c["address_raw"]] for c in clients.values()],
    "reservations": [[f["date"], f["end"], f["cpf"], f["kind"], "A" if f["approved"] else "P",
                      sorted({r["Status"] for r in f["rows"]}), len(f["rows"])] for f in final],
    "blocks": sorted(set(blocks)),
}

def lit(obj):
    return "'" + json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("'", "''") + "'::jsonb"

PRICE = """case when x.k <> 'diaria' then null
            when extract(isodow from x.d) in (6, 7)
              or exists (select 1 from public.holidays h where h.date = x.d and h.active)
            then s.price_weekend else s.price_weekday end"""

parts = {}
parts["1-clientes"] = f"""insert into public.clients (cpf, name, phone, email, address_raw, source)
select x->>0, x->>1, nullif(x->>2, ''), nullif(x->>3, ''), nullif(x->>4, ''), 'importacao'
from jsonb_array_elements({lit(payload["clients"])}) x
on conflict (cpf) do nothing;"""

parts["2-reservas"] = f"""with s as (select price_weekday, price_weekend, deposit_percent from public.settings where id = 1),
x as (
  select (e->>0)::date d, nullif(e->>1, '')::date de, e->>2 cpf, e->>3 k, e->>4 st, e->5 orig, (e->>6)::int n
  from jsonb_array_elements({lit(payload["reservations"])}) e
)
insert into public.reservations
  (client_id, event_date, event_date_end, kind, base_value, total_value, deposit_percent,
   status, payment_status, source, import_data, notes)
select c.id, x.d, x.de, x.k, {PRICE}, {PRICE}, s.deposit_percent, 'reservada',
       case x.st when 'A' then 'nao_informado' else 'pendente' end, 'importacao',
       jsonb_build_object('arquivo', 'reservas-04-11-2026-a-31-03-2029.pdf', 'status_original', x.orig, 'linhas', x.n),
       case x.st when 'P' then 'Importado do PDF como "Pendente": pagamento a confirmar.' end
from x cross join s
join public.clients c on c.cpf = x.cpf
where not exists (select 1 from public.reservations r where r.client_id = c.id and r.event_date = x.d and r.source = 'importacao');"""

parts["3-bloqueios"] = f"""insert into public.blocks (date, reason, source)
select (d #>> '{{}}')::date, 'Manutenção', 'importacao' from jsonb_array_elements({lit(payload["blocks"])}) d
on conflict (date) do nothing;"""

import os
out = sys.argv[2] if len(sys.argv) > 2 else "saida"
os.makedirs(out, exist_ok=True)
for k, v in parts.items():
    open(os.path.join(out, k + ".sql"), "w", encoding="utf-8").write(v + "\n")
print(f"clientes={len(payload['clients'])} reservas={len(payload['reservations'])} bloqueios={len(payload['blocks'])} "
      f"pacotes={[(f['kind'], f['date']) for f in final if f['kind'] != 'diaria']}", file=sys.stderr)
