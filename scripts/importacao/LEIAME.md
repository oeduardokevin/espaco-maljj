# Importação do PDF de reservas

Usado uma vez na etapa 2 (04/11/2026) para trazer as reservas do sistema antigo.

```bash
pip install pdfplumber
python ler_pdf.py "reservas-04-11-2026-a-31-03-2029.pdf"   # gera rows.json
python gerar_sql.py rows.json saida                        # gera saida/1-clientes.sql, 2-reservas.sql, 3-bloqueios.sql
```

Rode os três SQL na ordem, no SQL Editor do Supabase. Eles não duplicam nada se
forem executados de novo.

Regras aplicadas (combinadas com o cliente):

| No PDF | No sistema |
|---|---|
| "Manutenção" | bloqueio da data, motivo "Manutenção" |
| "Aprovado" | reserva confirmada, pagamento **não informado** |
| "Pendente" | reserva confirmada, pagamento **pendente** |
| CPF da proprietária em 02/12/2026 | fora |
| Mesma pessoa pedindo a mesma data várias vezes | uma reserva só |
| 24+25/12 ou 31/12+01/01 da mesma pessoa | um pacote (Natal / Ano Novo), valor a definir |
| Datas com clientes diferentes | todas entram e aparecem como **conflito** na agenda |

Resultado em 04/11/2026: 164 clientes, 185 reservas (2 pacotes), 20 bloqueios,
11 datas em conflito. As 172 datas ocupadas do PDF conferem 1 a 1 com o banco.

`rows.json` e `saida/` contêm dados pessoais e estão no `.gitignore`.
