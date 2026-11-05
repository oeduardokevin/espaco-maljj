// Lê o comprovante de pagamento com a OpenAI e confere com a reserva.
// Pode ser chamada pela página do contrato (com o token do link) ou pelo painel (equipe logada).
// A chave fica só no secret OPENAI_API_KEY do Supabase.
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
const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const PROMPT = `Você confere comprovantes de pagamento brasileiros (Pix, TED, depósito) para um espaço de festas.
Leia a imagem ou o PDF e devolva só o que estiver escrito no comprovante. Não invente: se um campo não aparece, use null.
- valor: número em reais (ex.: 162.5).
- data: AAAA-MM-DD da transação; hora: HH:MM.
- status_transacao: "concluida" se o pagamento foi realizado/efetivado; "agendada" se é um agendamento; "pendente" se está em processamento; "nao_informado" se não diz.
- recebedor_nome: nome da pessoa ou empresa que RECEBEU o dinheiro (destinatário/favorecido). Nunca coloque aqui o nome do banco ou da instituição de pagamento.
- recebedor_banco: a instituição/banco do recebedor (ex.: Banco Inter, Nubank).
- recebedor_documento: CPF/CNPJ do recebedor (do favorecido, não do banco) como aparece (pode estar mascarado com *).
- recebedor_chave: a chave Pix do recebedor, se aparecer.
- id_transacao: o ID/código de autenticação (no Pix, o "ID da transação" que costuma começar com E).
- eh_comprovante: false se a imagem não for um comprovante de pagamento.
- legivel: false se não der para ler o valor com segurança.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    eh_comprovante: { type: "boolean" },
    legivel: { type: "boolean" },
    valor: { type: ["number", "null"] },
    data: { type: ["string", "null"] },
    hora: { type: ["string", "null"] },
    status_transacao: { type: "string", enum: ["concluida", "agendada", "pendente", "nao_informado"] },
    tipo: { type: "string", enum: ["pix", "transferencia", "deposito", "boleto", "outro"] },
    pagador_nome: { type: ["string", "null"] },
    pagador_documento: { type: ["string", "null"] },
    pagador_banco: { type: ["string", "null"] },
    recebedor_nome: { type: ["string", "null"] },
    recebedor_documento: { type: ["string", "null"] },
    recebedor_chave: { type: ["string", "null"] },
    recebedor_banco: { type: ["string", "null"] },
    id_transacao: { type: ["string", "null"] },
  },
  required: [
    "eh_comprovante", "legivel", "valor", "data", "hora", "status_transacao", "tipo", "pagador_nome", "pagador_documento",
    "pagador_banco", "recebedor_nome", "recebedor_documento", "recebedor_chave", "recebedor_banco", "id_transacao",
  ],
};

type Extract = {
  eh_comprovante: boolean; legivel: boolean; valor: number | null; data: string | null; hora: string | null;
  status_transacao: string; tipo: string; pagador_nome: string | null; pagador_documento: string | null; pagador_banco: string | null;
  recebedor_nome: string | null; recebedor_documento: string | null; recebedor_chave: string | null; recebedor_banco: string | null;
  id_transacao: string | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: { receipt_id?: string; token?: string };
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido." }, 400); }
  if (!body.receipt_id || !/^[0-9a-f-]{36}$/i.test(body.receipt_id)) return json({ error: "Comprovante inválido." }, 400);

  const { data: rc } = await admin
    .from("receipts")
    .select("*, contract:contracts(token)")
    .eq("id", body.receipt_id)
    .maybeSingle();
  if (!rc) return json({ error: "Comprovante não encontrado." }, 404);

  // Quem pode pedir: a equipe logada, ou o cliente com o token do próprio contrato.
  let staffId: string | null = null;
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (jwt.split(".").length === 3) {
    const { data } = await admin.auth.getUser(jwt);
    if (data.user) {
      const { data: prof } = await admin.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
      if (prof) staffId = data.user.id;
    }
  }
  const byClient = !!body.token && rc.source === "cliente" && rc.contract?.token === body.token;
  if (!staffId && !byClient) return json({ error: "Sem permissão." }, 403);

  // O cliente não pode ficar pedindo leitura de novo (cada leitura custa).
  if (!staffId && rc.ai_status && rc.ai_status !== "erro") {
    return json({ status: rc.ai_status, cached: true });
  }

  const finish = async (fields: Record<string, unknown>) => {
    await admin.from("receipts").update({ ...fields, ai_checked_at: new Date().toISOString() }).eq("id", rc.id);
  };

  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) {
    await finish({ ai_status: "erro", ai_notes: ["A chave da OpenAI ainda não foi configurada."] });
    return json({ status: "erro", error: "sem_chave" });
  }
  if (rc.mime && /heic|heif/i.test(rc.mime)) {
    await finish({ ai_status: "ilegivel", ai_notes: ["Foto em formato HEIC (iPhone) não pode ser lida. Peça um print ou PDF."] });
    return json({ status: "ilegivel" });
  }

  await admin.from("receipts").update({ ai_status: "lendo" }).eq("id", rc.id);

  try {
    // Dados para conferir
    const [{ data: res }, { data: st }] = await Promise.all([
      admin.from("reservation_overview").select("id, created_at, total_value, deposit_percent, paid_total, status, source").eq("id", rc.reservation_id).single(),
      admin.from("settings").select("pix_key, pix_holder, receipt_auto_confirm").eq("id", 1).single(),
    ]);
    if (!res || !st) throw new Error("Reserva ou configurações não encontradas.");

    // Arquivo
    const file = await admin.storage.from("comprovantes").download(rc.path);
    if (file.error || !file.data) throw new Error("Não foi possível abrir o arquivo do comprovante.");
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    const b64 = encodeBase64(bytes);
    const mime = rc.mime || file.data.type || "image/jpeg";
    const part = mime === "application/pdf"
      ? { type: "input_file", filename: "comprovante.pdf", file_data: `data:application/pdf;base64,${b64}` }
      : { type: "input_image", image_url: `data:${mime};base64,${b64}`, detail: "high" };

    const ai = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        input: [{ role: "user", content: [{ type: "input_text", text: PROMPT }, part] }],
        temperature: 0,
        max_output_tokens: 900,
        text: { format: { type: "json_schema", name: "comprovante", strict: true, schema: SCHEMA } },
      }),
    });
    if (!ai.ok) {
      const t = await ai.text();
      console.error("OpenAI", ai.status, t.slice(0, 500));
      const msg = ai.status === 401 ? "Chave da OpenAI inválida." : ai.status === 429 ? "Limite ou saldo da OpenAI atingido." : `Falha na OpenAI (${ai.status}).`;
      await finish({ ai_status: "erro", ai_notes: [msg] });
      return json({ status: "erro", error: msg });
    }
    const out = await ai.json();
    const text: string = out.output_text
      ?? out.output?.flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? []).find((c: { type: string }) => c.type === "output_text")?.text
      ?? "";
    const x = JSON.parse(text) as Extract;

    // ── Conferência ──────────────────────────────────────────────────────
    const notes: string[] = [];
    let status: "confere" | "divergente" | "ilegivel" = "confere";
    const flag = (n: string) => { notes.push(n); status = "divergente"; };

    if (!x.eh_comprovante || !x.legivel || x.valor == null) {
      status = "ilegivel";
      notes.push(!x.eh_comprovante ? "A imagem não parece ser um comprovante de pagamento." : "Não deu para ler o valor com segurança.");
    } else {
      // Recebedor
      // Chave de qualquer tipo (CPF, CNPJ, telefone, e-mail, aleatória). CPF/CNPJ costumam vir mascarados
      // ("***.968.736-**"): basta o trecho visível estar dentro da chave cadastrada.
      const keyDigits = onlyDigits(st.pix_key).replace(/^55(?=\d{10,11}$)/, "");
      const keyText = String(st.pix_key ?? "").trim().toLowerCase();
      const docOk = [x.recebedor_documento, x.recebedor_chave].some((v) => {
        if (!v) return false;
        if (keyText.includes("@") || /^[0-9a-f-]{36}$/.test(keyText)) return String(v).trim().toLowerCase() === keyText;
        const d = onlyDigits(v).replace(/^55(?=\d{10,11}$)/, "");
        return keyDigits.length >= 6 && d.length >= 6 && (keyDigits.includes(d) || d.includes(keyDigits));
      });
      // Nome: pelo menos 2 palavras do titular (ou todas, se tiver só uma) aparecem no nome do recebedor.
      const STOP = new Set(["ltda", "me", "epp", "eireli", "espaco", "de", "da", "do", "das", "dos", "e"]);
      const holderWords = norm(st.pix_holder).split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
      const recv = norm(x.recebedor_nome);
      const hits = holderWords.filter((w) => recv.split(/\s+/).includes(w)).length;
      const nameOk = recv.includes("maljj") || (holderWords.length > 0 && hits >= Math.min(2, holderWords.length));
      if (!nameOk && !docOk) flag(`Recebedor não parece ser o ${st.pix_holder} (${x.recebedor_nome ?? "sem nome"}).`);

      // Situação
      if (x.status_transacao === "agendada") flag("Pagamento AGENDADO, não concluído.");
      if (x.status_transacao === "pendente") flag("Pagamento ainda em processamento.");

      // Valor x sinal que falta
      const depositValue = res.total_value != null ? Math.round(Number(res.total_value) * Number(res.deposit_percent)) / 100 : null;
      const dueDeposit = depositValue != null ? Math.max(depositValue - Number(res.paid_total ?? 0), 0) : null;
      if (dueDeposit != null && dueDeposit > 0 && x.valor + 0.01 < dueDeposit) {
        flag(`Valor ${brl(x.valor)} menor que o sinal que falta (${brl(dueDeposit)}).`);
      } else if (dueDeposit != null && x.valor > dueDeposit + 0.01 && dueDeposit > 0) {
        notes.push(`Valor acima do sinal (sinal: ${brl(dueDeposit)}).`);
      }

      // Data
      if (x.data && /^\d{4}-\d{2}-\d{2}$/.test(x.data)) {
        // Reserva feita pelo site: o Pix do sinal só aparece depois que ela existe, então pagamento antes disso é suspeito.
        const created = new Date(res.created_at).getTime();
        const createdDay = new Date(created - 3 * 3600_000).toISOString().slice(0, 10); // dia em Brasília
        const hasTime = !!x.hora && /^\d{2}:\d{2}$/.test(x.hora);
        const paid = new Date(`${x.data}T${hasTime ? x.hora : "12:00"}:00-03:00`).getTime();
        const dataBR = x.data.split("-").reverse().join("/");
        if (res.source === "site" && (hasTime ? paid < created - 30 * 60_000 : x.data < createdDay)) {
          flag(`Pagamento feito antes da reserva existir (${dataBR}${hasTime ? " às " + x.hora : ""}).`);
        }
        if (paid > Date.now() + 2 * 3600_000) flag("Data do pagamento está no futuro.");
      } else {
        notes.push("Data do pagamento não aparece.");
      }

      // Mesmo comprovante já usado
      if (x.id_transacao && x.id_transacao.length >= 8) {
        const { data: dup } = await admin.from("receipts").select("id, reservation_id").eq("ai_e2e", x.id_transacao).neq("id", rc.id).limit(1);
        if (dup && dup.length) flag(dup[0].reservation_id === rc.reservation_id ? "Este comprovante já foi enviado antes." : "Este comprovante já foi usado em OUTRA reserva.");
      }
    }

    const paidAt = x.data && /^\d{4}-\d{2}-\d{2}$/.test(x.data) ? `${x.data}T${x.hora && /^\d{2}:\d{2}$/.test(x.hora) ? x.hora : "12:00"}:00-03:00` : null;
    await finish({
      ai_status: status,
      ai_amount: x.valor,
      ai_paid_at: paidAt,
      ai_e2e: x.id_transacao,
      ai_notes: notes,
      ai_data: { ...x, modelo: MODEL },
    });

    // Confirmação automática (se ligada nas configurações)
    let autoConfirmed = false;
    if (status === "confere" && st.receipt_auto_confirm && rc.status === "pendente" && x.valor) {
      const kind = Number(res.paid_total ?? 0) > 0 ? "parcial" : "sinal";
      const { data: pay, error: pe } = await admin
        .from("payments")
        .insert({
          reservation_id: rc.reservation_id, amount: x.valor, paid_at: x.data ?? new Date().toISOString().slice(0, 10),
          kind, method: x.tipo === "pix" ? "pix" : x.tipo === "transferencia" ? "transferencia" : "outro",
          receipt_path: rc.path, notes: "Confirmado automaticamente pela leitura do comprovante.",
        })
        .select("id")
        .single();
      if (!pe && pay) {
        await admin.from("receipts").update({ status: "aprovado", payment_id: pay.id, reviewed_at: new Date().toISOString() }).eq("id", rc.id);
        autoConfirmed = true;
      }
    }

    return json({ status, notes, valor: x.valor, auto_confirmed: autoConfirmed });
  } catch (e) {
    console.error(e);
    await finish({ ai_status: "erro", ai_notes: [e instanceof Error ? e.message : "Erro ao ler o comprovante."] });
    return json({ status: "erro", error: "Não foi possível ler o comprovante." });
  }
});
