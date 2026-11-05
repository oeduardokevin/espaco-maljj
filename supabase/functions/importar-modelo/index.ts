// Converte um contrato em PDF no modelo do sistema (marcação + variáveis), usando a OpenAI.
// Só a equipe logada pode chamar. A chave fica no secret OPENAI_API_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MODEL = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";
const MAX_BYTES = 8 * 1024 * 1024;

const VARS = `{{NUMERO_CONTRATO}} número do contrato · {{NOME_CLIENTE}} · {{CPF_CLIENTE}} · {{TELEFONE_CLIENTE}} · {{EMAIL_CLIENTE}} ·
{{ENDERECO_CLIENTE}} · {{DATA_EVENTO}} (por extenso) · {{HORARIO_EVENTO}} · {{CAPACIDADE}} · {{PRECO_SEMANA}} · {{PRECO_FIM_DE_SEMANA}} ·
{{PRECO_GAS}} · {{PRECO_FLIPERAMA}} · {{GAS}} (Sim/Não) · {{FLIPERAMA}} (Sim/Não) · {{VALOR_LOCACAO}} · {{VALOR_ADICIONAIS}} · {{VALOR_TOTAL}} ·
{{PERCENTUAL_SINAL}} · {{VALOR_SINAL}} · {{VALOR_RESTANTE}} · {{PRAZO_RESTANTE}} · {{PIX_CHAVE}} · {{PIX_TITULAR}} · {{PIX_BANCO}} · {{DATA_ASSINATURA}}`;

const PROMPT = `Transforme este contrato de locação de espaço de festas em um MODELO reutilizável, em português, mantendo o texto e a ordem das cláusulas fiéis ao original.
Regras de formatação (texto puro, sem markdown além disto):
- Primeira linha: "# " + título do contrato.
- Cada cláusula começa numa linha "## " + número e título (ex.: "## 1. OBJETO DA LOCAÇÃO").
- Itens de lista começam com "- ".
- Parágrafos separados por uma linha em branco.
Troque os dados que mudam a cada cliente/reserva pelas variáveis abaixo (use exatamente esses nomes, com chaves duplas):
${VARS}
Mantenha fixos os dados do espaço (razão social, CNPJ, endereço do espaço). Onde houver espaço para assinatura, linhas de "____" ou campos em branco do cliente, use a variável correspondente ou remova a linha de assinatura (a assinatura é feita no sistema).
Responda só com o modelo, sem comentários.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = jwt.split(".").length === 3 ? await admin.auth.getUser(jwt) : { data: { user: null } };
  if (!u.user) return json({ error: "Entre no painel para importar." }, 401);
  const { data: prof } = await admin.from("profiles").select("id").eq("id", u.user.id).maybeSingle();
  if (!prof) return json({ error: "Sem permissão." }, 403);

  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) return json({ error: "A chave da OpenAI ainda não foi configurada." }, 400);

  let body: { file_base64?: string; mime?: string };
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido." }, 400); }
  const b64 = body.file_base64 ?? "";
  if (!b64 || b64.length * 0.75 > MAX_BYTES) return json({ error: "Envie um PDF de até 8 MB." }, 400);
  const mime = body.mime === "application/pdf" ? "application/pdf" : body.mime?.startsWith("image/") ? body.mime : null;
  if (!mime) return json({ error: "Formato não suportado. Use PDF." }, 400);

  const part = mime === "application/pdf"
    ? { type: "input_file", filename: "contrato.pdf", file_data: `data:application/pdf;base64,${b64}` }
    : { type: "input_image", image_url: `data:${mime};base64,${b64}`, detail: "high" };

  const ai = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: MODEL,
      input: [{ role: "user", content: [{ type: "input_text", text: PROMPT }, part] }],
      temperature: 0,
      max_output_tokens: 12000,
    }),
  });
  if (!ai.ok) {
    const t = await ai.text();
    console.error("OpenAI", ai.status, t.slice(0, 500));
    const msg = ai.status === 401 ? "Chave da OpenAI inválida." : ai.status === 429 ? "Limite ou saldo da OpenAI atingido." : `Falha na OpenAI (${ai.status}).`;
    return json({ error: msg }, 502);
  }
  const out = await ai.json();
  const text: string = out.output_text
    ?? out.output?.flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? []).find((c: { type: string }) => c.type === "output_text")?.text
    ?? "";
  const clean = text.replace(/^```[a-z]*\n?/i, "").replace(/```\s*$/, "").trim();
  if (clean.length < 200) return json({ error: "Não consegui ler o contrato desse arquivo." }, 422);
  return json({ body: clean });
});
