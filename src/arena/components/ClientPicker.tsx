import { useMemo, useState } from "react";
import { Loader2, Phone, Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { maskPhone, onlyDigits } from "@/lib/masks";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useArenaClients, useSaveClient, type ArenaClient } from "../agendaData";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca o cliente pelo nome ou telefone; se não existir, cadastra ali mesmo (nome + celular). */
export function ClientPicker({ value, onChange, optional }: { value: ArenaClient | null; onChange: (c: ArenaClient | null) => void; optional?: boolean }) {
  const { data: clients = [] } = useArenaClients();
  const save = useSaveClient();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [phone, setPhone] = useState("");

  const results = useMemo(() => {
    const t = norm(q.trim());
    if (!t) return clients.slice(0, 6);
    const d = onlyDigits(q);
    return clients.filter((c) => norm(c.name).includes(t) || (d.length >= 3 && onlyDigits(c.phone ?? "").includes(d))).slice(0, 8);
  }, [q, clients]);

  async function create() {
    const name = q.trim();
    if (name.length < 2) return toast.error("Escreva o nome do cliente.");
    const digits = onlyDigits(phone);
    if (digits && digits.length < 10) return toast.error("Celular incompleto.");
    try {
      const c = await save.mutateAsync({ name, phone: digits || null });
      onChange(c); setCreating(false); setQ(""); setPhone("");
    } catch { toast.error("Não foi possível cadastrar agora."); }
  }

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-tint/[0.04] p-3 ring-1 ring-inset ring-border">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold/20 font-bold text-gold-soft">{value.name.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{value.name}</p>
          <p className="truncate text-[13px] text-muted-foreground">{value.phone ? formatPhone(value.phone) : "Sem telefone"}</p>
        </div>
        <button type="button" onClick={() => onChange(null)} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-tint/[0.06]" aria-label="Trocar cliente"><X className="h-4 w-4" /></button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          className="field pl-10"
          placeholder={optional ? "Cliente (opcional): nome ou celular" : "Nome ou celular do cliente"}
          value={q}
          onChange={(e) => { setQ(e.target.value); setCreating(false); }}
          aria-label="Buscar cliente"
        />
      </div>
      {creating ? (
        <div className="space-y-2 rounded-2xl bg-gold/[0.08] p-3 ring-1 ring-inset ring-gold/30">
          <p className="text-[13.5px] font-semibold">Novo cliente: {q.trim() || "…"}</p>
          <div className="relative">
            <Phone className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input className="field pl-10 tabular" inputMode="tel" placeholder="Celular (WhatsApp)" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} autoFocus />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setCreating(false)}>Voltar</Button>
            <Button type="button" className="flex-1" onClick={create} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Cadastrar</Button>
          </div>
        </div>
      ) : (
        <div className="max-h-56 overflow-y-auto rounded-2xl ring-1 ring-inset ring-border">
          {results.map((c) => (
            <button key={c.id} type="button" onClick={() => onChange(c)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-tint/[0.05]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-tint/[0.06] text-[13px] font-bold">{c.name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
              <span className="text-[12.5px] tabular text-muted-foreground">{c.phone ? formatPhone(c.phone) : ""}</span>
            </button>
          ))}
          <button type="button" onClick={() => setCreating(true)} className={cn("flex w-full items-center gap-3 px-3.5 py-3 text-left font-semibold text-gold-soft hover:bg-gold/[0.08]", results.length > 0 && "border-t border-border")}>
            <UserPlus className="h-4 w-4" /> {q.trim() ? `Cadastrar "${q.trim()}"` : "Cadastrar cliente novo"}
          </button>
        </div>
      )}
    </div>
  );
}
