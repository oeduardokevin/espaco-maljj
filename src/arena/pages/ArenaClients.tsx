import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, MessageCircle, Repeat, Search, UserPlus, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { brl, formatCpf, formatPhone, waLink } from "@/lib/format";
import { cpfValid, maskCpf, maskPhone, onlyDigits } from "@/lib/masks";
import { cn } from "@/lib/utils";
import { WEEKDAYS, hLabel } from "../data";
import {
  KIND_LABEL, KIND_STYLE, PAY_LABEL, PAY_STYLE, dueOf, friendlyError, hhmm, useArenaClients, useClientHistory, useOpenBalances, useSaveClient,
  type ArenaClient,
} from "../agendaData";
import { BookingSheet } from "../components/BookingSheet";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function ClientForm({ client, open, onOpenChange, onSaved }: { client: ArenaClient | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved?: (c: ArenaClient) => void }) {
  const save = useSaveClient();
  const [f, setF] = useState({ name: "", phone: "", email: "", cpf: "", notes: "" });
  useEffect(() => {
    if (open) setF({ name: client?.name ?? "", phone: client?.phone ? maskPhone(client.phone) : "", email: client?.email ?? "", cpf: client?.cpf ? maskCpf(client.cpf) : "", notes: client?.notes ?? "" });
  }, [open, client]);
  async function submit() {
    if (f.name.trim().length < 2) return toast.error("Informe o nome.");
    const phone = onlyDigits(f.phone);
    if (phone && phone.length < 10) return toast.error("Celular incompleto.");
    const cpf = onlyDigits(f.cpf);
    if (cpf && !cpfValid(cpf)) return toast.error("CPF inválido. Confira os números.");
    try {
      const c = await save.mutateAsync({ id: client?.id, name: f.name, phone: phone || null, email: f.email.trim() || null, cpf: onlyDigits(f.cpf) || null, notes: f.notes.trim() || null });
      toast.success(client ? "Cliente atualizado." : "Cliente cadastrado.");
      onSaved?.(c); onOpenChange(false);
    } catch (e) { toast.error(friendlyError(e)); }
  }
  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span>
      <input className="field" value={f[k]} onChange={(e) => setF({ ...f, [k]: k === "phone" ? maskPhone(e.target.value) : k === "cpf" ? maskCpf(e.target.value) : e.target.value })} {...props} />
    </label>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{client ? "Editar cliente" : "Novo cliente"}</DialogTitle>
        <DialogDescription className="-mt-3">Só o nome é obrigatório.</DialogDescription>
        <div className="space-y-4">
          {input("name", "Nome", { autoFocus: true })}
          {input("phone", "Celular (WhatsApp)", { inputMode: "tel", placeholder: "(31) 99999-9999" })}
          <div className="grid grid-cols-2 gap-3">
            {input("cpf", "CPF", { inputMode: "numeric", placeholder: "000.000.000-00", className: "field tabular" })}
            {input("email", "E-mail", { type: "email" })}
          </div>
          {input("notes", "Observação")}
          <Button size="lg" className="w-full" onClick={submit} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Salvar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ClientDetail({ client, onClose, onEdit }: { client: ArenaClient | null; onClose: () => void; onEdit: () => void }) {
  const { data, isLoading } = useClientHistory(client?.id ?? null);
  const [openId, setOpenId] = useState<string | null>(null);
  const today = new Date().toLocaleDateString("en-CA");
  const stats = useMemo(() => {
    const b = data?.bookings ?? [];
    const past = b.filter((x) => x.date <= today);
    return {
      games: past.length,
      paid: b.reduce((s, x) => s + (x.payment_status === "pago" ? x.price : x.paid_amount), 0),
      due: past.reduce((s, x) => s + dueOf(x), 0),
      next: [...b].filter((x) => x.date >= today).sort((x, y) => (x.date + x.start_time).localeCompare(y.date + y.start_time)).slice(0, 4),
      history: past.slice(0, 30),
    };
  }, [data, today]);
  const series = (data?.series ?? []).filter((s) => s.active && s.ends_on >= today);
  const wa = client?.phone ? waLink(client.phone, `Olá, ${client.name.split(" ")[0]}! Aqui é da Arena Maljj.`) : null;

  return (
    <>
      <Dialog open={!!client} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="gap-0 p-0 sm:max-w-xl sm:p-0">
          {client && (
            <>
              <div className="hero-espresso px-6 pb-5 pt-6 sm:rounded-t-2xl">
                <div className="flex items-center gap-3 pr-10">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gold/20 text-[20px] font-bold text-gold-bright">{client.name.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0">
                    <DialogTitle className="truncate text-[22px] font-bold text-espresso-fg">{client.name}</DialogTitle>
                    <DialogDescription className="text-[14px] text-espresso-muted">{[client.phone ? formatPhone(client.phone) : "Sem telefone", client.cpf ? `CPF ${formatCpf(client.cpf)}` : null].filter(Boolean).join(" · ")}</DialogDescription>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {wa && <Button asChild size="sm" className="h-9"><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>}
                  <Button size="sm" variant="outline" className="h-9 border-white/20 bg-transparent text-espresso-fg hover:bg-white/10 hover:text-espresso-fg" onClick={onEdit}>Editar</Button>
                </div>
              </div>
              <div className="space-y-5 p-6">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  {[{ l: "Jogos", v: String(stats.games) }, { l: "Pago", v: brl(stats.paid) }, { l: "Em aberto", v: brl(stats.due), warn: stats.due > 0 }].map((x) => (
                    <div key={x.l} className="rounded-2xl bg-tint/[0.04] p-3 ring-1 ring-inset ring-border">
                      <p className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">{x.l}</p>
                      <p className={cn("mt-1 text-[17px] font-bold tabular", x.warn && "text-destructive")}>{isLoading ? "…" : x.v}</p>
                    </div>
                  ))}
                </div>

                {series.length > 0 && (
                  <div>
                    <p className="mb-2 text-[13px] font-bold uppercase tracking-wider text-muted-foreground">Mensalista</p>
                    {series.map((s) => (
                      <div key={s.id} className="flex items-center gap-3 rounded-2xl bg-[hsl(var(--court-orange)/0.10)] p-3.5 ring-1 ring-inset ring-[hsl(var(--court-orange)/0.3)]">
                        <Repeat className="h-5 w-5 text-[hsl(var(--court-orange))]" />
                        <div className="min-w-0 flex-1 text-[14px]">
                          <p className="font-semibold">Toda {WEEKDAYS[s.weekday].toLowerCase()}, {hLabel(hhmm(s.start_time))} às {hLabel(hhmm(s.end_time))}</p>
                          <p className="text-muted-foreground">{brl(s.price_hour)} a hora · até {new Date(s.ends_on + "T12:00:00").toLocaleDateString("pt-BR")}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {[{ t: "Próximos jogos", list: stats.next }, { t: "Histórico", list: stats.history }].map((g) => g.list.length > 0 && (
                  <div key={g.t}>
                    <p className="mb-2 text-[13px] font-bold uppercase tracking-wider text-muted-foreground">{g.t}</p>
                    <ul className="divide-y divide-border rounded-2xl ring-1 ring-inset ring-border">
                      {g.list.map((b) => (
                        <li key={b.id}>
                          <button type="button" onClick={() => setOpenId(b.id)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-tint/[0.04]">
                            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", KIND_STYLE[b.kind].dot)} />
                            <span className="min-w-0 flex-1 text-[14px]">
                              <span className="font-semibold">{new Date(b.date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}</span>
                              <span className="text-muted-foreground"> · {hLabel(hhmm(b.start_time))}–{hLabel(hhmm(b.end_time))} · {KIND_LABEL[b.kind]}</span>
                            </span>
                            <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", PAY_STYLE[b.payment_status].chip)}>{PAY_LABEL[b.payment_status]}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {!isLoading && !stats.next.length && !stats.history.length && <p className="text-center text-[14px] text-muted-foreground">Ainda sem reservas.</p>}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <BookingSheet id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

export default function ArenaClients() {
  const { data: clients = [], isLoading } = useArenaClients();
  const { data: open = [] } = useOpenBalances();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"todos" | "aberto">("todos");
  const [editing, setEditing] = useState<ArenaClient | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const selectedId = params.get("c");
  const selected = clients.find((c) => c.id === selectedId) ?? null;

  const dueBy = useMemo(() => {
    const m: Record<string, number> = {};
    for (const b of open) if (b.client_id) m[b.client_id] = (m[b.client_id] ?? 0) + dueOf(b);
    return m;
  }, [open]);

  const list = useMemo(() => {
    const t = norm(q.trim()), d = onlyDigits(q);
    return clients.filter((c) => (filter === "aberto" ? (dueBy[c.id] ?? 0) > 0 : true) && (!t || norm(c.name).includes(t) || (d.length >= 3 && onlyDigits(c.phone ?? "").includes(d))));
  }, [clients, q, filter, dueBy]);
  const totalDue = Object.values(dueBy).reduce((s, v) => s + v, 0);
  const select = (id: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set("c", id); else n.delete("c"); return n; }, { replace: true });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="hidden font-display text-[34px] leading-none lg:block">Clientes</h1>
          <p className="text-[14.5px] text-muted-foreground lg:mt-2">{clients.length} {clients.length === 1 ? "cliente" : "clientes"}{totalDue > 0 ? ` · ${brl(totalDue)} em aberto` : ""}</p>
        </div>
        <Button onClick={() => { setEditing(null); setFormOpen(true); }}><UserPlus /> Novo cliente</Button>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className="field pl-10" placeholder="Buscar por nome ou celular" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cliente" />
        </div>
        <div className="flex rounded-full bg-tint/[0.05] p-1">
          {([["todos", "Todos"], ["aberto", "Em aberto"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} className={cn("h-9 rounded-full px-4 text-[14px] font-semibold", filter === k ? "bg-surface shadow-card" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-16" />)}</div>
      ) : list.length === 0 ? (
        <EmptyState icon={Users} title={clients.length ? "Ninguém com esse filtro" : "Nenhum cliente ainda"} text={clients.length ? "Tente outro nome ou limpe a busca." : "Os clientes entram aqui ao fazer a primeira reserva, ou pelo botão Novo cliente."} />
      ) : (
        <ul className="card divide-y divide-border overflow-hidden p-0">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => select(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-tint/[0.03] sm:px-5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold/15 font-bold text-gold-soft">{c.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{c.phone ? formatPhone(c.phone) : "Sem telefone"}</span>
                </span>
                {(dueBy[c.id] ?? 0) > 0 && <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-[12.5px] font-semibold text-destructive">{brl(dueBy[c.id])}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ClientForm client={editing} open={formOpen} onOpenChange={setFormOpen} onSaved={(c) => !editing && select(c.id)} />
      <ClientDetail client={selected} onClose={() => select(null)} onEdit={() => { setEditing(selected); setFormOpen(true); }} />
    </div>
  );
}
