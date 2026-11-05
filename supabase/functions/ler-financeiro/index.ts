// Lê nota fiscal, cupom, recibo, comprovante ou extrato bancário (foto ou PDF) e devolve os lançamentos,
// já classificados como entrada ou despesa do Espaço Maljj. Só a equipe usa. Não grava nada: o painel
// mostra para conferir e só salva o que a pessoa confirmar.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MODEL = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const prompt = (cats: string[], holder: string, key: string) => `Você organiza o financeiro de um espaço de festas, o Espaço Maljj (CNPJ 46.941.905/0001-67). O dinheiro do espaço é recebido na chave Pix ${key}, em nome de ${holder}.
Leia a imagem ou o PDF (nota fiscal, cupom, recibo, comprovante de pagamento, boleto ou extrato bancário) e liste os lançamentos.
Sempre do ponto de vista do espaço:
- "despesa": dinheiro que o espaço PAGOU (compra, conta de luz/água/internet, salário/diária de funcionário, manutenção, imposto, tarifa bancária, Pix enviado).
- "entrada": dinheiro que o espaço RECEBEU (Pix recebido, depósito, transferência recebida, pagamento de cliente).
Regras:
- Nota fiscal, cupom, recibo de compra ou boleto pago = UMA despesa com o valor TOTAL (não liste item por item).
- Comprovante de Pix/transferência: se quem recebeu foi ${holder}, a chave ${key} ou o Espaço Maljj, é entrada; se um deles aparece como pagador, é despesa.
- Extrato bancário: um lançamento por linha de movimentação (créditos = entrada, débitos = despesa). Ignore linhas de saldo, totais e rendimento zerado.
- valor: número positivo em reais (ex.: 162.5). data: AAAA-MM-DD (se o ano não aparecer, use o ano do documento).
- descricao: curta e clara em português (ex.: "Produtos de limpeza — Supermercado BH", "Conta de luz CEMIG out/2026", "Pix recebido de Maria Souza").
- categoria (só para despesa): escolha exatamente uma destas: ${cats.join(", ")}. Se nenhuma servir, use "Outros". Para entrada, use null.
- forma: pix, dinheiro, cartao, boleto, transferencia ou outro ("nao_informado" se não der para saber).
- contraparte: quem pagou (entrada) ou quem recebeu (despesa): loja, empresa ou pessoa. null se não aparecer.
- id_transacao: ID do Pix/autenticação, se houver.
- resumo: uma frase dizendo o que é o documento.
Não invente: se o documento não tem valor legível, devolva lancamentos vazio e explique no resumo.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    tipo_documento: { type: "string", enum: ["nota_fiscal", "cupom", "recibo", "comprovante", "extrato", "boleto", "outro"] },
    resumo: { type: "string" },
    lancamentos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          tipo: { type: "string", enum: ["entrada", "despesa"] },
          valor: { type: "number" },
          data: { type: ["string", "null"] },
          descricao: { type: "string" },
          categoria: { type: ["string", "null"] },
          forma: { type: "string", enum: ["pix", "dinheiro", "cartao", "boleto", "transferencia", "outro", "nao_informado"] },
          contraparte: { type: ["string", "null"] },
          id_transacao: { type: ["string", "null"] },
        },
        required: ["tipo", "valor", "data", "descricao", "categoria", "forma", "contraparte", "id_transacao"],
      },
    },
  },
  required: ["tipo_documento", "resumo", "lancamentos"],
};

type Line = {
  tipo: "entrada" | "despesa"; valor: number; data: string | null; descricao: string; categoria: string | null;
  forma: string | null; contraparte: string | null; id_transacao: string | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Só a equipe logada.
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = jwt.split(".").length === 3 ? await admin.auth.getUser(jwt) : { data: { user: null } };
  if (!u.user) return json({ error: "Entre no painel para usar a leitura." }, 401);
  const { data: prof } = await admin.from("profiles").select("id").eq("id", u.user.id).maybeSingle();
  if (!prof) return json({ error: "Sem permissão." }, 403);

  let body: { path?: string; mime?: string };
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido." }, 400); }
  const path = String(body.path ?? "");
  if (!/^[\w./-]{5,200}$/.test(path) || path.includes("..")) return json({ error: "Arquivo inválido." }, 400);
  if (/heic|heif/i.test(body.mime ?? "") || /\.(heic|heif)$/i.test(path)) {
    return json({ error: "Foto em formato HEIC (iPhone) não pode ser lida. Tire um print da foto ou envie em PDF/JPG." }, 400);
  }

  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) return json({ error: "A chave da OpenAI ainda não foi configurada." }, 400);

  const [{ data: cats }, { data: st }] = await Promise.all([
    admin.from("expense_categories").select("id, name").order("sort"),
    admin.from("settings").select("pix_holder, pix_key").eq("id", 1).single(),
  ]);
  const catList = (cats ?? []) as { id: string; name: string }[];

  const file = await admin.storage.from("financeiro").download(path);
  if (file.error || !file.data) return json({ error: "Não foi possível abrir o arquivo." }, 404);
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  const mime = body.mime || file.data.type || "image/jpeg";
  const b64 = encodeBase64(bytes);
  const part = mime === "application/pdf"
    ? { type: "input_file", filename: "documento.pdf", file_data: `data:application/pdf;base64,${b64}` }
    : { type: "input_image", image_url: `data:${mime};base64,${b64}`, detail: "high" };

  const ai = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: MODEL,
      input: [{ role: "user", content: [{ type: "input_text", text: prompt(catList.map((c) => c.name), st?.pix_holder ?? "Espaço Maljj", st?.pix_key ?? "") }, part] }],
      temperature: 0,
      max_output_tokens: 8000,
      text: { format: { type: "json_schema", name: "financeiro", strict: true, schema: SCHEMA } },
    }),
  });
  if (!ai.ok) {
    const t = await ai.text();
    console.error("OpenAI", ai.status, t.slice(0, 500));
    return json({ error: ai.status === 401 ? "Chave da OpenAI inválida." : ai.status === 429 ? "Limite ou saldo da OpenAI atingido." : `Falha na leitura (${ai.status}).` }, 502);
  }
  const out = await ai.json();
  const text: string = out.output_text
    ?? out.output?.flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? []).find((c: { type: string }) => c.type === "output_text")?.text
    ?? "";
  let parsed: { tipo_documento: string; resumo: string; lancamentos: Line[] };
  try { parsed = JSON.parse(text); } catch { return json({ error: "A leitura veio incompleta. Tente uma foto mais nítida ou um arquivo menor." }, 502); }

  const today = new Date().toISOString().slice(0, 10);
  const lines = parsed.lancamentos
    .filter((l) => l.valor > 0)
    .map((l) => ({
      ...l,
      valor: Math.round(l.valor * 100) / 100,
      forma: l.forma === "nao_informado" ? null : l.forma,
      data: l.data && /^\d{4}-\d{2}-\d{2}$/.test(l.data) ? l.data : null,
      category_id: l.tipo === "despesa"
        ? (catList.find((c) => norm(c.name) === norm(l.categoria)) ?? catList.find((c) => norm(c.name) === "outros"))?.id ?? null
        : null,
    }));

  // Já lançado? (mesmo valor e mesma data em despesas, outras entradas ou pagamentos de reserva)
  const dates = [...new Set(lines.map((l) => l.data).filter(Boolean))] as string[];
  const [exp, inc, pay] = dates.length
    ? await Promise.all([
      admin.from("expenses").select("amount, date").in("date", dates),
      admin.from("incomes").select("amount, date").in("date", dates),
      admin.from("payments").select("amount, paid_at").in("paid_at", dates),
    ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const seen = new Set<string>([
    ...((exp.data ?? []) as { amount: number; date: string }[]).map((x) => `despesa|${x.date}|${Number(x.amount).toFixed(2)}`),
    ...((inc.data ?? []) as { amount: number; date: string }[]).map((x) => `entrada|${x.date}|${Number(x.amount).toFixed(2)}`),
    ...((pay.data ?? []) as { amount: number; paid_at: string }[]).map((x) => `entrada|${x.paid_at}|${Number(x.amount).toFixed(2)}`),
  ]);

  // Entrada que parece pagamento de cliente: sugere a reserva pelo nome de quem pagou.
  const { data: open } = await admin
    .from("reservation_overview")
    .select("id, client_name, event_date, remaining, status")
    .neq("status", "cancelada")
    .gt("remaining", 0)
    .gte("event_date", new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10));
  const openRes = (open ?? []) as { id: string; client_name: string; event_date: string; remaining: number }[];

  const result = lines.map((l) => {
    let reserva: { id: string; client_name: string; event_date: string; remaining: number } | null = null;
    if (l.tipo === "entrada" && l.contraparte) {
      const words = norm(l.contraparte).split(/\s+/).filter((w) => w.length >= 3);
      const cands = openRes
        .map((r) => {
          const n = norm(r.client_name).split(/\s+/);
          const hits = words.filter((w) => n.includes(w)).length;
          return { r, hits, first: n[0] === words[0] };
        })
        .filter((x) => x.first && x.hits >= 2)
        .sort((a, b) => b.hits - a.hits || Math.abs(a.r.remaining - l.valor) - Math.abs(b.r.remaining - l.valor));
      if (cands.length) reserva = cands[0].r;
    }
    return {
      ...l,
      futura: !!l.data && l.data > today,
      repetido: !!l.data && seen.has(`${l.tipo}|${l.data}|${l.valor.toFixed(2)}`),
      reserva,
    };
  });

  return json({ tipo_documento: parsed.tipo_documento, resumo: parsed.resumo, lancamentos: result });
});
