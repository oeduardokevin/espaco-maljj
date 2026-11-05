import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, FileText, FileUp, Loader2, Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ContractBody } from "@/components/contract/ContractBody";
import { useActiveTemplate } from "@/data/queries";
import { TEMPLATE_VARS } from "@/lib/contractText";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./SettingsSection";

const EXAMPLE: Record<string, string> = {
  NUMERO_CONTRATO: "0001", NOME_CLIENTE: "Maria da Silva", CPF_CLIENTE: "123.456.789-09", TELEFONE_CLIENTE: "(31) 99999-0000",
  EMAIL_CLIENTE: "maria@email.com", ENDERECO_CLIENTE: "Rua das Flores, 10, Botafogo, Ribeirão das Neves/MG",
  DATA_EVENTO: "12 de junho de 2027", HORARIO_EVENTO: "10h às 22h", CAPACIDADE: "100", PRECO_SEMANA: "R$ 500,00",
  PRECO_FIM_DE_SEMANA: "R$ 900,00", PRECO_GAS: "R$ 40,00", PRECO_FLIPERAMA: "R$ 30,00", GAS: "Sim", FLIPERAMA: "Não",
  VALOR_LOCACAO: "R$ 900,00", VALOR_ADICIONAIS: "R$ 40,00", VALOR_TOTAL: "R$ 940,00", PERCENTUAL_SINAL: "30%",
  VALOR_SINAL: "R$ 282,00", VALOR_RESTANTE: "R$ 658,00", PRAZO_RESTANTE: "5 de junho de 2027", PIX_CHAVE: "136.968.736-24", PIX_TIPO: "CPF",
  PIX_TITULAR: "Maria Alice Rocha Santos", PIX_BANCO: "Banco Inter", DATA_ASSINATURA: "4 de novembro de 2026",
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1] ?? "");
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

/** Converte o texto de um .docx para a marcação do modelo (títulos em caixa alta viram cláusulas). */
function docxTextToTemplate(raw: string) {
  return raw
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .map((l) => (/^\d+\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ ]{4,}$/.test(l) ? `## ${l}` : /^[•·▪-]\s+/.test(l) ? `- ${l.replace(/^[•·▪-]\s+/, "")}` : l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function ContractTemplateSettings() {
  const qc = useQueryClient();
  const { data: tpl, isLoading } = useActiveTemplate();
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"editar" | "ver">("editar");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (tpl) setBody(tpl.body); }, [tpl]);
  const dirty = !!tpl && body !== tpl.body;

  function insertVar(k: string) {
    const el = ref.current;
    const token = `{{${k}}}`;
    if (!el) return setBody((b) => b + token);
    const { selectionStart: a, selectionEnd: b } = el;
    const next = body.slice(0, a) + token + body.slice(b);
    setBody(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + token.length, a + token.length); });
  }

  async function importFile(file: File) {
    setImporting(true);
    try {
      if (/\.docx$/i.test(file.name)) {
        const mammoth = await import("mammoth");
        const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
        setBody(docxTextToTemplate(value));
      } else if (/\.(txt|md)$/i.test(file.name)) {
        setBody(docxTextToTemplate(await file.text()));
      } else if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        if (file.size > 8 * 1024 * 1024) { toast.error("PDF muito grande (máximo 8 MB)."); return; }
        const b64 = await fileToBase64(file);
        const { data, error } = await supabase.functions.invoke("importar-modelo", { body: { file_base64: b64, mime: "application/pdf" } });
        const msg = (data as { error?: string } | null)?.error;
        if (error || msg || !(data as { body?: string })?.body) {
          let detail = msg;
          if (!detail && error && "context" in error) {
            try { detail = (await (error as { context: Response }).context.json()).error; } catch { /* sem detalhe */ }
          }
          toast.error(detail || "Não foi possível ler o PDF.");
          return;
        }
        setBody((data as { body: string }).body);
      } else {
        toast.error("Importe em PDF, Word (.docx) ou texto (.txt).");
        return;
      }
      setMode("editar");
      toast.success("Modelo importado. Revise o texto e as variáveis e salve.");
    } catch {
      toast.error("Não foi possível ler o arquivo.");
    } finally {
      setImporting(false);
    }
  }

  async function save() {
    if (!tpl) return;
    if (!body.includes("{{NOME_CLIENTE}}") || !body.includes("{{DATA_EVENTO}}")) {
      return toast.error("O modelo precisa ter pelo menos {{NOME_CLIENTE}} e {{DATA_EVENTO}}.");
    }
    setSaving(true);
    const { error } = await supabase.from("contract_templates").update({ body }).eq("id", tpl.id);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar o modelo.");
    await qc.invalidateQueries({ queryKey: ["template"] });
    toast.success("Modelo salvo. Vale para os próximos contratos gerados.");
  }

  const preview = body.replace(/\{\{\s*([A-Z_]+)\s*\}\}/g, (_, k) => EXAMPLE[k] ?? `{{${k}}}`);

  if (isLoading) return <div className="skeleton h-96 rounded-[26px]" />;

  return (
    <div className="space-y-3">
      <SettingsSection
        icon={FileText}
        title="Modelo do contrato"
        description="Texto e regras do espaço usados em todo contrato novo. Contratos já assinados não mudam."
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="glass inline-flex rounded-full p-1">
            {([["editar", "Editar", Pencil], ["ver", "Ver como fica", Eye]] as const).map(([id, label, Icon]) => (
              <button key={id} onClick={() => setMode(id)} className={cn("flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold", mode === id ? "glass-gold" : "text-foreground/70")}>
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-[14px] font-semibold text-gold-soft hover:bg-tint/[0.05]">
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} {importing ? "Lendo o arquivo…" : "Importar modelo (PDF ou Word)"}
            <input type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }} />
          </label>
          {dirty && (
            <button onClick={() => setBody(tpl!.body)} className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-[14px] text-muted-foreground hover:bg-tint/[0.05]">
              <RotateCcw className="h-4 w-4" /> Desfazer
            </button>
          )}
        </div>

        {mode === "editar" ? (
          <>
            <textarea
              ref={ref}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              spellCheck
              className="field h-[52dvh] resize-y py-3 text-[14px] leading-relaxed"
            />
            <p className="mt-2 text-[12px] text-muted-foreground">
              Marcação: <b># </b>título · <b>## </b>cláusula · <b>- </b>item de lista · linha em branco separa parágrafos.
            </p>
            <p className="label mb-2 mt-4">Toque para inserir uma informação da reserva</p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_VARS.map((v) => (
                <button key={v.key} onClick={() => insertVar(v.key)} className="rounded-full border border-border bg-tint/[0.03] px-3 py-1.5 text-[12px] font-semibold hover:border-gold/50 hover:text-gold-soft" title={`{{${v.key}}}`}>
                  {v.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="surface max-h-[60dvh] overflow-y-auto rounded-2xl p-5">
            <p className="mb-4 text-center text-[12px] text-muted-foreground">Exemplo com dados fictícios</p>
            <ContractBody body={preview} />
          </div>
        )}
      </SettingsSection>

      <div className="flex justify-end">
        <Button onClick={save} disabled={!dirty || saving} size="lg" className="w-full sm:w-auto">
          {saving && <Loader2 className="animate-spin" />} Salvar modelo
        </Button>
      </div>
    </div>
  );
}
