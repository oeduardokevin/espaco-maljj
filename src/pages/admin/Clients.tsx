import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { CalendarHeart, CalendarPlus, Globe, MessageCircle, Pencil, PenLine, Repeat, Search, Upload, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { ClientDetail } from "@/components/clients/ClientDetail";
import { ClientEditDialog } from "@/components/clients/ClientEditDialog";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { useAllReservations, useClients } from "@/data/queries";
import { capVariants } from "@/lib/listMotion";
import { todayISO } from "@/lib/dates";
import { dateBR, firstWord, formatCpf, formatPhone, waLink } from "@/lib/format";
import { openNewReservation } from "@/lib/uiEvents";
import { thisMonth } from "@/lib/finance";
import { Avatar, Chip, IconAction, KpiCard } from "@/components/kit";
import { cn } from "@/lib/utils";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.3 } } };
type Filter = "todos" | "novos" | "recorrentes" | "com_festa";

function SourceChip({ source }: { source: string }) {
  if (source === "site") return <Chip tone="gold" icon={Globe}>Site</Chip>;
  if (source === "importacao") return <Chip tone="muted" icon={Upload}>Importado</Chip>;
  return <Chip tone="info" icon={PenLine}>Painel</Chip>;
}

export default function Clients() {
  const { data: clients, isLoading } = useClients();
  const { data: reservations } = useAllReservations();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const [filter, setFilter] = useState<Filter>("todos");
  const [openId, setOpenId] = useState<string | null>(null);
  const [edit, setEdit] = useState<"novo" | "editar" | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const today = todayISO();
  const ym = thisMonth();
  const open = useMemo(() => (clients ?? []).find((c) => c.id === openId) ?? null, [clients, openId]);

  // Busca geral (?cliente=id) abre a ficha direto.
  useEffect(() => {
    const id = params.get("cliente");
    if (id) { setOpenId(id); const n = new URLSearchParams(params); n.delete("cliente"); setParams(n, { replace: true }); }
    // Botão + do celular: ?novo=cliente abre o cadastro.
    if (params.get("novo") === "cliente") { setEdit("novo"); const n = new URLSearchParams(params); n.delete("novo"); setParams(n, { replace: true }); }
  }, [params, setParams]);

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; next?: string; last?: string }>();
    for (const r of reservations ?? []) {
      if (r.status === "cancelada") continue;
      const s = m.get(r.client_id) ?? { count: 0 };
      s.count++;
      if (r.event_date >= today && (!s.next || r.event_date < s.next)) s.next = r.event_date;
      if (r.event_date < today && (!s.last || r.event_date > s.last)) s.last = r.event_date;
      m.set(r.client_id, s);
    }
    return m;
  }, [reservations, today]);

  const counts = useMemo(() => {
    const list = clients ?? [];
    return {
      todos: list.length,
      novos: list.filter((c) => c.created_at.slice(0, 7) === ym).length,
      recorrentes: list.filter((c) => (stats.get(c.id)?.count ?? 0) >= 2).length,
      com_festa: list.filter((c) => !!stats.get(c.id)?.next).length,
    };
  }, [clients, stats, ym]);

  const filtered = useMemo(() => {
    let list = clients ?? [];
    if (filter === "novos") list = list.filter((c) => c.created_at.slice(0, 7) === ym);
    if (filter === "recorrentes") list = list.filter((c) => (stats.get(c.id)?.count ?? 0) >= 2);
    if (filter === "com_festa") list = [...list.filter((c) => !!stats.get(c.id)?.next)].sort((a, b) => stats.get(a.id)!.next!.localeCompare(stats.get(b.id)!.next!));
    const t = norm(query.trim());
    if (!t) return list;
    const digits = t.replace(/\D/g, "");
    return list.filter((c) =>
      norm(c.name).includes(t) ||
      (c.email || "").toLowerCase().includes(t) ||
      (digits.length >= 3 && ((c.cpf || "").includes(digits) || (c.phone || "").includes(digits))),
    );
  }, [clients, query, filter, stats, ym]);

  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? "todos" : f));

  return (
    <>
      <PageHeader
        title="Clientes"
        icon={Users}
        tone="info"
        subtitle={clients ? `${clients.length} clientes cadastrados · toque para ver o histórico` : "Cadastro, histórico de reservas e pagamentos"}
        actions={<Button onClick={() => setEdit("novo")}><UserPlus /> Novo cliente</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard icon={Users} tone="espresso" label="Total de clientes" value={counts.todos} onClick={() => setFilter("todos")} active={filter === "todos"} loading={isLoading} />
        <KpiCard icon={UserPlus} tone="success" label="Novos este mês" value={counts.novos} onClick={() => toggle("novos")} active={filter === "novos"} loading={isLoading} />
        <KpiCard icon={Repeat} tone="plum" label="Recorrentes" value={counts.recorrentes} hint="2 reservas ou mais" onClick={() => toggle("recorrentes")} active={filter === "recorrentes"} loading={isLoading} />
        <KpiCard icon={CalendarHeart} tone="gold" label="Com festa marcada" value={counts.com_festa} hint="Ordenados pela data" onClick={() => toggle("com_festa")} active={filter === "com_festa"} loading={isLoading} />
      </div>

      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
        <input
          className="field h-11 rounded-full pl-11 shadow-card"
          placeholder="Buscar por nome, CPF, telefone ou e-mail"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          inputMode="search"
        />
      </div>

      {isLoading && (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-[68px]" />)}</div>
      )}

      {!isLoading && filtered.length === 0 && (
        <EmptyState icon={Users} title={q ? "Nenhum cliente encontrado" : "Nenhum cliente aqui"} text={q ? "Tente outro nome, CPF ou telefone." : "Tente outro filtro."} />
      )}

      {filtered.length > 0 && (
        <div className="card overflow-hidden">
          <div className="th hidden grid-cols-[minmax(0,2.2fr)_1.1fr_1.1fr_0.9fr_1.1fr_132px] gap-4 border-b border-border bg-tint/[0.025] px-5 py-3 lg:grid">
            <span>Nome</span><span>CPF</span><span>Telefone</span><span>Origem</span><span>Reservas</span><span className="text-right">Ações</span>
          </div>
          {filtered.map((c, i) => {
            const s = stats.get(c.id);
            const wa = waLink(c.phone, `Olá, ${firstWord(c.name)}! Aqui é do Espaço Maljj.`);
            return (
              <motion.div
                key={c.id}
                initial="h"
                animate="s"
                variants={capVariants(ITEM, i)}
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(c.id)}
                onKeyDown={(e) => { if (e.key === "Enter") setOpenId(c.id); }}
                className="flex cursor-pointer items-center gap-3 border-b border-border px-4 py-3 transition-colors last:border-b-0 hover:bg-gold/[0.04] focus-visible:bg-gold/[0.06] focus-visible:outline-none lg:grid lg:grid-cols-[minmax(0,2.2fr)_1.1fr_1.1fr_0.9fr_1.1fr_132px] lg:gap-4 lg:px-5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={c.name} />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold">{c.name}</p>
                    <p className="truncate text-[12.5px] text-muted-foreground">
                      <span className="lg:hidden">{formatPhone(c.phone)} · </span>{c.email || (s?.count ? `${s.count} ${s.count === 1 ? "reserva" : "reservas"}` : "Sem e-mail")}
                    </p>
                  </div>
                </div>
                <span className="tabular hidden text-[14px] text-foreground/80 lg:block">{c.cpf ? formatCpf(c.cpf) : "—"}</span>
                <span className="tabular hidden text-[14px] text-foreground/80 lg:block">{formatPhone(c.phone)}</span>
                <span className="hidden lg:block"><SourceChip source={c.source} /></span>
                <div className="hidden text-[13px] lg:block">
                  <p className="font-semibold">{s?.count ?? 0} {s?.count === 1 ? "reserva" : "reservas"}</p>
                  {s?.next ? (
                    <p className="flex items-center gap-1 text-[12px] font-semibold text-gold-soft"><CalendarHeart className="h-3 w-3" /> {dateBR(s.next)}</p>
                  ) : s?.last ? <p className="text-[12px] text-muted-foreground">última {dateBR(s.last)}</p> : null}
                </div>
                <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                  {s?.next && <span className="mr-1 lg:hidden"><Chip tone="gold" icon={CalendarHeart}>{dateBR(s.next, { day: "2-digit", month: "2-digit" })}</Chip></span>}
                  {wa && <a href={wa} target="_blank" rel="noreferrer" title="WhatsApp" aria-label="WhatsApp" className="hidden h-9 w-9 place-items-center rounded-full text-success transition-colors hover:bg-success/10 sm:grid"><MessageCircle className="h-[18px] w-[18px]" /></a>}
                  <IconAction icon={CalendarPlus} label="Nova reserva" className="hidden sm:grid" onClick={() => openNewReservation({ client: c })} />
                  <IconAction icon={Pencil} label="Editar" className={cn("hidden lg:grid")} onClick={() => { setOpenId(c.id); setEdit("editar"); }} />
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <ClientDetail
        client={open}
        onClose={() => setOpenId(null)}
        onEdit={() => setEdit("editar")}
        onOpenReservation={setSheetId}
        onNewReservation={() => { const c = open; setOpenId(null); openNewReservation({ client: c }); }}
      />
      <ClientEditDialog
        open={edit !== null}
        onOpenChange={(o) => !o && setEdit(null)}
        client={edit === "editar" ? open : null}
        onSaved={(id) => setOpenId(id)}
      />
      <ReservationSheet reservationId={sheetId} onClose={() => setSheetId(null)} />
    </>
  );
}
