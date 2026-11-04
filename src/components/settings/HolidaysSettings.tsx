import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCog, ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { fetchHolidays } from "@/data/queries";
import { dateBR } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { Holiday } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";

const SCOPE_LABEL: Record<Holiday["scope"], string> = {
  nacional: "Nacional",
  estadual: "Estadual (MG)",
  municipal: "Municipal",
  facultativo: "Ponto facultativo",
};

export function HolidaysSettings() {
  const qc = useQueryClient();
  const [year, setYear] = useState(() => Number(todayISO().slice(0, 4)));
  const { data, isLoading } = useQuery({
    queryKey: ["holidays", year],
    queryFn: () => fetchHolidays(`${year}-01-01`, `${year}-12-31`),
  });
  const [form, setForm] = useState({ date: "", name: "", scope: "municipal" as Holiday["scope"] });
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["holidays"] }),
    qc.invalidateQueries({ queryKey: ["calendar"] }),
  ]);

  async function toggle(h: Holiday) {
    setBusy(h.id);
    const { error } = await supabase.from("holidays").update({ active: !h.active }).eq("id", h.id);
    setBusy(null);
    if (error) return toast.error("Não foi possível alterar.");
    await refresh();
  }

  async function remove(h: Holiday) {
    setBusy(h.id);
    const { error } = await supabase.from("holidays").delete().eq("id", h.id);
    setBusy(null);
    if (error) return toast.error("Não foi possível remover.");
    toast.success("Feriado removido.");
    await refresh();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.date || !form.name.trim()) return toast.error("Informe a data e o nome.");
    setAdding(true);
    const { error } = await supabase.from("holidays").insert({ date: form.date, name: form.name.trim(), scope: form.scope, active: true });
    setAdding(false);
    if (error) return toast.error(error.message.includes("duplicate") ? "Já existe um feriado nessa data." : "Não foi possível adicionar.");
    toast.success("Feriado adicionado.");
    setForm({ date: "", name: "", scope: form.scope });
    if (form.date.slice(0, 4) !== String(year)) setYear(Number(form.date.slice(0, 4)));
    await refresh();
  }

  return (
    <div className="space-y-3">
      <SettingsSection
        icon={CalendarCog}
        title="Feriados"
        description="Feriado ativo cobra o valor de fim de semana e aparece marcado no calendário do site."
      >
        <div className="mb-4 flex items-center justify-between">
          <button onClick={() => setYear(year - 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Ano anterior">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <p className="text-lg font-bold tabular">{year}</p>
          <button onClick={() => setYear(year + 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Próximo ano">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {isLoading && <div className="skeleton h-48" />}
        <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70">
          {(data ?? []).map((h) => (
            <div key={h.id} className={cn("flex items-center gap-3 px-4 py-3", !h.active && "opacity-60")}>
              <div className="w-[72px] shrink-0">
                <p className="text-[15px] font-bold tabular">{dateBR(h.date, { day: "2-digit", month: "2-digit" })}</p>
                <p className="text-[12px] text-muted-foreground">{dateBR(h.date, { weekday: "short" }).replace(".", "")}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{h.name}</p>
                <p className="text-[12px] text-muted-foreground">{SCOPE_LABEL[h.scope]}</p>
              </div>
              {!h.auto && (
                <button
                  onClick={() => remove(h)}
                  disabled={busy === h.id}
                  className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Remover ${h.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <Switch checked={h.active} disabled={busy === h.id} onCheckedChange={() => toggle(h)} aria-label={`Ativar ${h.name}`} />
            </div>
          ))}
          {!isLoading && (data ?? []).length === 0 && <p className="px-4 py-6 text-center text-muted-foreground">Nenhum feriado neste ano.</p>}
        </div>
        <p className="mt-3 text-[13px] text-muted-foreground">
          Carnaval e Corpus Christi vêm desligados (são ponto facultativo). Ligue se quiser cobrar valor de fim de semana nesses dias.
        </p>
      </SettingsSection>

      <SettingsSection icon={Plus} title="Adicionar feriado" description="Para feriados de Minas Gerais ou de Ribeirão das Neves.">
        <form onSubmit={add} className="grid gap-4 sm:grid-cols-[160px_1fr_180px_auto] sm:items-end">
          <label className="block">
            <span className="label mb-2 block">Data</span>
            <input type="date" className="field" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </label>
          <label className="block">
            <span className="label mb-2 block">Nome</span>
            <input className="field" placeholder="Ex.: Aniversário da cidade" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="block">
            <span className="label mb-2 block">Tipo</span>
            <select className="field" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as Holiday["scope"] })}>
              <option value="municipal">Municipal</option>
              <option value="estadual">Estadual (MG)</option>
              <option value="facultativo">Ponto facultativo</option>
            </select>
          </label>
          <Button type="submit" disabled={adding} className="h-12">
            {adding ? <Loader2 className="animate-spin" /> : <Plus />} Adicionar
          </Button>
        </form>
      </SettingsSection>
    </div>
  );
}
