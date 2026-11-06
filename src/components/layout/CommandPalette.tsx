import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command as Cmd } from "cmdk";
import { CalendarPlus, CornerDownLeft, FileSignature, Search, User, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAllReservations, useClients } from "@/data/queries";
import { dateBR, formatPhone } from "@/lib/format";
import { onOpenSearch, openNewReservation } from "@/lib/uiEvents";
import { todayISO } from "@/lib/dates";
import { NAV } from "./nav";
import { ToneIcon, type Tone } from "@/components/kit";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca geral (Ctrl+K / ⌘K): clientes, reservas, telas e ações. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const { data: clients } = useClients();
  const { data: reservations } = useAllReservations();

  useEffect(() => onOpenSearch(() => setOpen(true)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (!open) setQ(""); }, [open]);

  const t = norm(q.trim());
  const digits = q.replace(/\D/g, "");
  const today = todayISO();

  const clientHits = useMemo(() => {
    if (t.length < 2) return [];
    return (clients ?? []).filter((c) => norm(c.name).includes(t) || (digits.length >= 3 && ((c.phone ?? "").includes(digits) || (c.cpf ?? "").includes(digits)))).slice(0, 6);
  }, [clients, t, digits]);

  const resHits = useMemo(() => {
    const list = (reservations ?? []).filter((r) => (r.event_date_end ?? r.event_date) >= today);
    if (t.length < 2) return list.slice(0, 4);
    return list.filter((r) => norm(r.client_name).includes(t) || dateBR(r.event_date).includes(q.trim())).slice(0, 6);
  }, [reservations, t, q, today]);

  const pages = NAV.filter((n) => !t || norm(n.label).includes(t) || norm(n.hint ?? "").includes(t));

  const go = (fn: () => void) => { setOpen(false); setTimeout(fn, 60); };

  const Item = ({ value, icon, tone, title, sub, onSelect }: { value: string; icon: LucideIcon; tone: Tone; title: string; sub?: string; onSelect: () => void }) => (
    <Cmd.Item
      value={value}
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 aria-selected:bg-gold/12 data-[selected=true]:bg-gold/12"
    >
      <ToneIcon icon={icon} tone={tone} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold">{title}</p>
        {sub && <p className="truncate text-[12.5px] text-muted-foreground">{sub}</p>}
      </div>
      <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground/0 [[data-selected=true]_&]:text-muted-foreground" />
    </Cmd.Item>
  );

  const Group = ({ heading, children }: { heading: string; children: React.ReactNode }) => (
    <Cmd.Group heading={heading} className="px-1.5 pb-1 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.1em] [&_[cmdk-group-heading]]:text-muted-foreground">
      {children}
    </Cmd.Group>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl sm:p-0">
        <DialogTitle className="sr-only">Buscar no painel</DialogTitle>
        <DialogDescription className="sr-only">Clientes, reservas, telas e ações</DialogDescription>
        <Cmd shouldFilter={false} className="flex max-h-[80dvh] flex-col">
          <div className="flex items-center gap-3 border-b border-border pl-4 pr-14 pt-3 sm:pt-0">
            <Search className="h-5 w-5 shrink-0 text-gold-soft" />
            <Cmd.Input
              value={q}
              onValueChange={setQ}
              autoFocus
              placeholder="Buscar cliente, telefone, data ou tela…"
              className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground/70"
            />
            <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground sm:block">Esc</kbd>
          </div>
          <Cmd.List className="overflow-y-auto pb-2">
            <Cmd.Empty className="px-4 py-8 text-center text-[14px] text-muted-foreground">Nada encontrado para “{q}”.</Cmd.Empty>

            <Group heading="Ações">
              <Item value="acao-nova-reserva" icon={CalendarPlus} tone="gold" title="Nova reserva" sub="Uma ou várias diárias seguidas" onSelect={() => go(() => openNewReservation())} />
            </Group>

            {clientHits.length > 0 && (
              <Group heading="Clientes">
                {clientHits.map((c) => (
                  <Item key={c.id} value={"c" + c.id} icon={User} tone="info" title={c.name} sub={[formatPhone(c.phone), c.cpf ? "CPF " + c.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : null].filter(Boolean).join(" · ")}
                    onSelect={() => go(() => navigate(`/admin/clientes?cliente=${c.id}`))} />
                ))}
              </Group>
            )}

            {resHits.length > 0 && (
              <Group heading={t.length >= 2 ? "Reservas" : "Próximas reservas"}>
                {resHits.map((r) => (
                  <Item key={r.id} value={"r" + r.id} icon={FileSignature} tone="success" title={r.client_name}
                    sub={`${dateBR(r.event_date)}${r.event_date_end ? ` a ${dateBR(r.event_date_end, { day: "2-digit", month: "2-digit" })}` : ""}`}
                    onSelect={() => go(() => navigate(`?reserva=${r.id}`))} />
                ))}
              </Group>
            )}

            {pages.length > 0 && (
              <Group heading="Ir para">
                {pages.map((n) => (
                  <Item key={n.to} value={"p" + n.to} icon={n.icon} tone="espresso" title={n.label} sub={n.hint} onSelect={() => go(() => navigate(n.to))} />
                ))}
              </Group>
            )}
          </Cmd.List>
        </Cmd>
      </DialogContent>
    </Dialog>
  );
}
