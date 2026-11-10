import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, LogOut, RotateCcw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Lista de ligações para espaços de festas, compartilhada por quem tem o código de acesso.
 * Não usa login do painel: o código é conferido no banco (funções prospect_list / prospect_update).
 */

type Lead = {
  id: string; n: number; nome: string; bairro: string | null; cidade: string; telefone: string;
  avaliacoes: number; maps: string | null; indicado: boolean; contatado: boolean;
  status: string; nota: string; por: string | null; em: string | null; removido: boolean;
};

const STATUS: [string, string][] = [
  ["", "Resultado da ligação"], ["nao_atendeu", "Não atendeu"], ["depois", "Ligar depois"],
  ["whats", "Mandei no WhatsApp"], ["reuniao", "Reunião marcada"], ["sem_interesse", "Sem interesse"], ["errado", "Número errado"],
];
const PEOPLE = ["Eduardo", "Samuel"];
const K_CODE = "maljj-prospect-code";
const K_WHO = "maljj-prospect-who";

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } },
  set: (k: string, v: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* ignora */ } },
};
const digits = (s: string) => s.replace(/\D/g, "");
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const isMobile = (p: string) => { const d = digits(p); return d.length === 11 && d[2] === "9"; };
const dm = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

function useNoIndex() {
  useEffect(() => {
    const prev = document.title;
    document.title = "Prospecção · Espaço Maljj";
    const m = document.createElement("meta");
    m.name = "robots"; m.content = "noindex, nofollow";
    document.head.appendChild(m);
    return () => { document.title = prev; m.remove(); };
  }, []);
}

export default function Prospeccao() {
  useNoIndex();
  const [code, setCode] = useState(() => store.get(K_CODE));
  const [who, setWho] = useState(() => store.get(K_WHO));
  const [authed, setAuthed] = useState<boolean | null>(code ? null : false);
  const [rows, setRows] = useState<Lead[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"lista" | "roteiro">("lista");
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const editing = useRef(false);
  const busy = useRef(0);

  const load = useCallback(async (c: string) => {
    const { data, error: err } = await supabase.rpc("prospect_list", { p_code: c });
    if (err) {
      if (err.code === "28000" || /codigo_invalido/.test(err.message)) { setAuthed(false); setError("Código incorreto."); store.set(K_CODE, ""); return; }
      setError("Não consegui carregar agora. Tente de novo em instantes."); return;
    }
    setError(""); setAuthed(true);
    if (!editing.current && busy.current === 0) setRows((data ?? []) as Lead[]);
  }, []);

  useEffect(() => {
    if (!code || authed === false) return;
    load(code);
    const t = setInterval(() => { if (document.visibilityState === "visible") load(code); }, 6000);
    const onVis = () => document.visibilityState === "visible" && load(code);
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [code, authed, load]);

  const save = async (r: Lead, patch: Partial<Lead>) => {
    setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    busy.current++;
    const { error: err } = await supabase.rpc("prospect_update", { p_code: code, p_id: r.id, p_patch: patch });
    busy.current--;
    if (err) setError("Não consegui salvar agora. Tente de novo."); else setError("");
    load(code);
  };

  const check = (r: Lead) =>
    save(r, r.contatado ? { contatado: false, por: null, em: null } : { contatado: true, por: who, em: new Date().toISOString() });
  const setStatus = (r: Lead, v: string) =>
    save(r, v && !r.contatado ? { status: v, contatado: true, por: who, em: new Date().toISOString() } : { status: v });

  const remove = (r: Lead, v: boolean) => save(r, { removido: v });
  const active = useMemo(() => rows.filter((r) => !r.removido), [rows]);
  const removed = rows.length - active.length;

  const visible = useMemo(() => {
    const nq = norm(q), dq = digits(q);
    return rows.filter((r) => {
      if (state === "trash") return r.removido;
      if (r.removido) return false;
      if (city && r.cidade !== city) return false;
      if (state === "todo" && r.contatado) return false;
      if (state === "done" && !r.contatado) return false;
      if (state === "meet" && r.status !== "reuniao") return false;
      if (nq && !(norm(`${r.nome} ${r.bairro ?? ""} ${r.cidade}`).includes(nq) || (dq && digits(r.telefone).includes(dq)))) return false;
      return true;
    });
  }, [rows, q, city, state]);

  const done = active.filter((r) => r.contatado).length;
  const meet = active.filter((r) => r.status === "reuniao").length;

  // ——— entrada ———
  if (authed !== true || !who) {
    return <Gate error={error} loading={authed === null} initialWho={who} onEnter={(c, w) => { store.set(K_CODE, c); store.set(K_WHO, w); setWho(w); setCode(c); setAuthed(null); setError(""); }} />;
  }

  const sair = () => { store.set(K_CODE, ""); setCode(""); setAuthed(false); setRows([]); };

  return (
    <div className="min-h-[100dvh] bg-muted/30 text-foreground">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">Espaços de festas para ligar</h1>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground">
              Belo Horizonte e Ribeirão das Neves. Marque o check ao falar com o espaço e anote o resultado: a lista é a mesma para os dois e atualiza sozinha, para ninguém ligar duas vezes para o mesmo lugar.
            </p>
          </div>
          <div className="shrink-0 text-right text-xs text-muted-foreground">
            <div>Você é <b className="text-foreground">{who}</b></div>
            <button className="mt-1 inline-flex items-center gap-1 underline" onClick={sair}><LogOut className="h-3 w-3" />Sair</button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5" aria-live="polite">
          <Stat label="Espaços" v={active.length} />
          <Stat label="Contatados" v={done} />
          <Stat label="Reuniões marcadas" v={meet} ok />
          <Stat label="Falta ligar" v={active.length - done} />
        </div>

        <div className="mt-6 flex gap-1 border-b">
          {([["lista", "Lista"], ["roteiro", "Roteiro da ligação"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
              className={`-mb-px border-b-[3px] px-3.5 py-2.5 text-sm font-bold ${tab === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`}>{l}</button>
          ))}
        </div>

        {error && <div className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        {tab === "roteiro" ? <Roteiro /> : (
          <>
            <div className="sticky top-0 z-10 -mx-4 mt-2 flex flex-wrap items-center gap-2 border-b bg-muted/80 px-4 py-3 backdrop-blur">
              <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nome, bairro ou telefone" aria-label="Buscar" className="min-w-0 flex-1 basis-56 bg-card" />
              <Seg value={city} onChange={setCity} opts={[["", "Todas"], ["Ribeirão das Neves", "Ribeirão das Neves"], ["Belo Horizonte", "BH"]]} />
              <Seg value={state} onChange={setState} opts={[["", "Todos"], ["todo", "Falta ligar"], ["done", "Contatados"], ["meet", "Reunião"], ...(removed ? [["trash", `Removidos (${removed})`] as [string, string]] : [])]} />
              <span className="w-full text-xs text-muted-foreground sm:ml-auto sm:w-auto">{visible.length} de {state === "trash" ? removed : active.length} espaços</span>
            </div>

            <div className="mt-3.5 flex flex-col gap-2">
              {authed && !rows.length && <Empty>Carregando a lista de espaços…</Empty>}
              {rows.length > 0 && !visible.length && <Empty>Nenhum espaço com esses filtros.</Empty>}
              {visible.map((r) => (
                <Row key={r.id} r={r} onCheck={() => check(r)} onStatus={(v) => setStatus(r, v)}
                  onNote={(v) => save(r, { nota: v })} onRemove={(v) => remove(r, v)} onFocus={(f) => { editing.current = f; }} />
              ))}
            </div>
            <p className="mt-6 text-xs text-muted-foreground">Nomes, telefones e avaliações tirados do Google Maps em 9 de novembro de 2026. Confira o número no Maps se algum não atender. “Indicado” marca os espaços que o Eduardo separou.</p>
          </>
        )}
      </div>
    </div>
  );
}

function Gate({ onEnter, error, loading, initialWho }: { onEnter: (code: string, who: string) => void; error: string; loading: boolean; initialWho: string }) {
  const [c, setC] = useState("");
  const [w, setW] = useState(initialWho);
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-muted/30 px-5">
      <form className="w-full max-w-sm space-y-4 rounded-2xl border bg-card p-6 shadow-sm"
        onSubmit={(e) => { e.preventDefault(); if (c.trim() && w) onEnter(c.trim().toLowerCase(), w); }}>
        <div>
          <h1 className="font-display text-2xl">Lista de prospecção</h1>
          <p className="mt-1 text-sm text-muted-foreground">Uso interno. Digite o código que o Eduardo te passou.</p>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="who">Quem é você?</label>
          <div className="flex gap-2" id="who">
            {PEOPLE.map((p) => (
              <button type="button" key={p} onClick={() => setW(p)} aria-pressed={w === p}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ${w === p ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>{p}</button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="code">Código de acesso</label>
          <Input id="code" value={c} onChange={(e) => setC(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="xxxxx-xxxxx" />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={!c.trim() || !w || loading}>{loading ? "Entrando…" : "Entrar"}</Button>
      </form>
    </div>
  );
}

const Stat = ({ label, v, ok }: { label: string; v: number; ok?: boolean }) => (
  <div className="min-w-[130px] rounded-xl border bg-card px-4 py-2.5">
    <b className={`block font-display text-3xl tabular-nums leading-tight ${ok ? "text-emerald-600" : ""}`}>{v}</b>
    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
  </div>
);

const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-2xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">{children}</div>
);

function Seg({ value, onChange, opts }: { value: string; onChange: (v: string) => void; opts: [string, string][] }) {
  return (
    <div className="inline-flex overflow-hidden rounded-lg border bg-card">
      {opts.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
          className={`px-3 py-2 text-[13px] font-semibold ${value === v ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}>{l}</button>
      ))}
    </div>
  );
}

function CopyBtn({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border bg-card px-2 py-1 text-xs font-bold hover:border-primary hover:text-primary"
      onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1400); } catch { /* ignora */ } }}>
      <Copy className="h-3 w-3" />{ok ? "Copiado" : label}
    </button>
  );
}

function Row({ r, onCheck, onStatus, onNote, onFocus, onRemove }: {
  r: Lead; onCheck: () => void; onStatus: (v: string) => void; onNote: (v: string) => void; onFocus: (f: boolean) => void; onRemove: (v: boolean) => void;
}) {
  const [ask, setAsk] = useState(false);
  const [nota, setNota] = useState(r.nota);
  useEffect(() => setNota(r.nota), [r.nota]);
  const link = r.maps ?? "#";
  return (
    <div className={`grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 rounded-2xl border bg-card p-3 md:grid-cols-[44px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)] md:gap-x-4 ${r.status === "reuniao" ? "border-emerald-600 shadow-[inset_4px_0_0_theme(colors.emerald.600)]" : ""} ${r.contatado ? "bg-emerald-50/60 dark:bg-emerald-950/20" : ""}`}>
      <button role="checkbox" aria-checked={r.contatado} aria-label={`${r.contatado ? "Desmarcar" : "Marcar"} ${r.nome} como contatado`} onClick={onCheck}
        className={`grid h-9 w-9 place-items-center rounded-lg border-2 ${r.contatado ? "border-emerald-600 bg-emerald-600 text-white" : "bg-card"}`}>
        {r.contatado && <Check className="h-5 w-5" strokeWidth={3.2} />}
      </button>
      <div className="min-w-0">
        <div className="break-words font-bold leading-tight">
          <a href={link} target="_blank" rel="noopener noreferrer" className="hover:text-primary hover:underline">{r.nome}</a>
          {r.indicado && <span className="ml-1.5 rounded bg-yellow-300 px-1.5 py-px align-[2px] text-[11px] font-extrabold uppercase tracking-wide text-yellow-950">Indicado</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted-foreground">
          <span>{r.bairro ? `${r.bairro} · ${r.cidade}` : r.cidade}</span><span>{r.avaliacoes} avaliações</span>
          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold hover:border-primary hover:text-primary">Maps<ExternalLink className="h-3 w-3" /></a>
        </div>
        {r.contatado && <div className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">Contatado{r.por ? ` por ${r.por}` : ""}{r.em ? ` em ${dm(r.em)}` : ""}</div>}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-1.5 md:col-start-auto">
        <code className="select-all whitespace-nowrap font-mono text-[15px]">{r.telefone}</code>
        <CopyBtn text={r.telefone} />
        {isMobile(r.telefone) && (
          <a className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-1 text-xs font-bold hover:border-primary hover:text-primary" href={`https://wa.me/55${digits(r.telefone)}`} target="_blank" rel="noopener noreferrer">WhatsApp<ExternalLink className="h-3 w-3" /></a>
        )}
      </div>
      <div className="col-start-2 flex min-w-0 flex-col gap-1.5 md:col-start-auto">
        <select value={r.status} onChange={(e) => onStatus(e.target.value)} aria-label={`Resultado da ligação para ${r.nome}`}
          className={`w-full rounded-lg border bg-card px-2.5 py-1.5 text-[13px] ${r.status === "reuniao" ? "font-bold text-emerald-700" : ""}`}>
          {STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="flex items-center justify-end gap-2 text-xs">
          {r.removido ? (
            <button onClick={() => onRemove(false)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold hover:border-primary hover:text-primary"><RotateCcw className="h-3 w-3" />Restaurar</button>
          ) : ask ? (
            <>
              <span className="text-muted-foreground">Tirar da lista?</span>
              <button onClick={() => { setAsk(false); onRemove(true); }} className="rounded-lg bg-destructive px-2 py-1 font-bold text-destructive-foreground">Remover</button>
              <button onClick={() => setAsk(false)} className="rounded-lg border px-2 py-1 font-bold">Cancelar</button>
            </>
          ) : (
            <button onClick={() => setAsk(true)} aria-label={`Remover ${r.nome} da lista`} title="Remover da lista" className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold text-muted-foreground hover:border-destructive hover:text-destructive"><Trash2 className="h-3 w-3" />Remover</button>
          )}
        </div>
        <input value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} placeholder="Anotação (nome, horário, retorno…)" aria-label={`Anotação sobre ${r.nome}`}
          onFocus={() => onFocus(true)} onBlur={() => { onFocus(false); if (nota !== r.nota) onNote(nota); }}
          className="w-full rounded-lg border bg-card px-2.5 py-1.5 text-[13px]" />
      </div>
    </div>
  );
}

const Say = ({ children, label = "Você" }: { children: React.ReactNode; label?: string }) => (
  <div className="my-2.5 rounded-lg border border-l-4 border-l-primary bg-card px-4 py-3">
    <small className="mb-1 block text-[11px] font-extrabold uppercase tracking-widest text-primary">{label}</small>{children}
  </div>
);
const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-7 font-display text-2xl first:mt-1">{children}</h2>;
const Tip = ({ children }: { children: React.ReactNode }) => <p className="my-1.5 text-sm text-muted-foreground">{children}</p>;

const MSG1 = "Oi, [nome]! Aqui é o Samuel, falei com você agora há pouco. Confirmando: [dia] às [hora] o Eduardo vai te mostrar o sistema de reservas [por vídeo / aí no espaço]. Qualquer coisa é só me chamar aqui.";
const MSG2 = "Oi, tudo bem? Aqui é o Samuel, trabalho com o Eduardo Kevin. Tentei te ligar agora há pouco. A gente faz um sistema de reservas para espaço de festa: a cliente vê as datas livres, assina o contrato e paga o sinal pelo celular, com a marca do seu espaço. Posso te ligar em outro horário pra explicar rapidinho?";

function Roteiro() {
  return (
    <div className="mt-5 max-w-[72ch] text-[15px]">
      <H>Antes de ligar</H>
      <ul className="list-disc space-y-1.5 pl-5">
        <li><b>O objetivo da ligação é só marcar uma conversa de 20 minutos com o Eduardo</b>, por vídeo ou no espaço. Não precisa vender nada pelo telefone.</li>
        <li>Melhores horários: de terça a sexta, das 10h às 12h e das 14h às 17h. No fim de semana o dono costuma estar tocando evento.</li>
        <li>Fale do jeito que você fala. O texto abaixo é um caminho, não é para ler palavra por palavra.</li>
        <li>Depois de cada ligação, marque o check e escolha o resultado na lista. Se ficou de ligar depois, anote o dia e o nome da pessoa.</li>
        <li>Não diga o nome dos espaços que já usam o sistema. Se perguntarem, fale que o Eduardo mostra na conversa.</li>
      </ul>
      <H>Abertura</H>
      <Say>Oi, tudo bem? Aqui é o Samuel. É do [nome do espaço]? … Quem cuida das reservas aí, é com você mesmo?</Say>
      <Tip>Se não for a pessoa certa, pergunte o nome de quem cuida e o melhor horário. Marque “Ligar depois” e anote.</Tip>
      <H>Explicar em uma frase</H>
      <Say>Vou ser rapidinho. Eu trabalho com o Eduardo, ele é aqui da região e faz sistema de reserva para espaço de festa. É um site com a marca do seu espaço: a cliente vê as datas livres, assina o contrato pelo celular e já paga o sinal no Pix, sem você precisar ficar respondendo no WhatsApp. Já tem espaço aqui perto usando.</Say>
      <H>Uma pergunta, e escute</H>
      <Say>Hoje, como vocês controlam as reservas? É mais pelo WhatsApp, caderno, planilha?</Say>
      <Tip>Deixe a pessoa falar. Repita com as palavras dela o que mais incomoda (“então você passa o dia respondendo se a data tá livre, né?”). É isso que faz ela querer a reunião.</Tip>
      <H>Pedir a reunião</H>
      <Say>O Eduardo gosta de mostrar funcionando, leva uns 20 minutos. Pra você é melhor por vídeo ou ele dar uma passada aí? Pode ser quinta de manhã ou sexta à tarde?</Say>
      <Tip>Dê duas opções de dia em vez de perguntar “quando você pode?”. Quando fechar, confirme o WhatsApp e mande a mensagem de confirmação lá embaixo.</Tip>
      <H>Se a pessoa disser…</H>
      <div className="grid gap-2.5">
        {[
          ["“Quanto custa?”", "A implantação é R$ 2.500, dá pra parcelar em até 12x no cartão, e depois R$ 130 por mês, que cobre o servidor, o domínio e o suporte. Fica pronto em 7 a 10 dias. Mas vale ver antes, porque é feito com a cara do seu espaço."],
          ["“Me manda pelo WhatsApp.”", "Mando sim. Te mando um vídeo curtinho mostrando. Posso te chamar amanhã pra saber o que achou?"],
          ["“Já uso um sistema.”", "Ah, legal. Qual vocês usam? A cliente consegue reservar e pagar sozinha por ele? (Se sim, agradeça. Se não, ofereça a conversa.)"],
          ["“Não tenho interesse.”", "Tranquilo, sem problema. Obrigado pelo tempo! (Marque “Sem interesse”. Não insista.)"],
          ["“Agora não posso falar.”", "Sem problema. Qual o melhor horário pra eu te ligar? (Marque “Ligar depois” com o horário.)"],
        ].map(([a, b]) => <div key={a} className="rounded-lg border bg-card px-4 py-3"><b className="mb-1 block">{a}</b>{b}</div>)}
      </div>
      <H>Mensagens prontas</H>
      <Tip>Troque o que está entre colchetes antes de enviar.</Tip>
      {[["Confirmação da reunião", MSG1], ["Quando ninguém atende", MSG2]].map(([l, t]) => (
        <div key={l} className="relative">
          <div className="absolute right-2.5 top-2.5"><CopyBtn text={t} /></div>
          <Say label={l}><span className="block pr-20">{t}</span></Say>
        </div>
      ))}
    </div>
  );
}
