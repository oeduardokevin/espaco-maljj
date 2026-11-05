import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Loader2, KeyRound, UserRound, Palette, Sun, Moon, CalendarCog, Banknote, FileText, BellRing, CalendarSync, DatabaseBackup } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";
import { PricesSettings } from "@/components/settings/PricesSettings";
import { ReceiptAiSettings } from "@/components/settings/ReceiptAiSettings";
import { HolidaysSettings } from "@/components/settings/HolidaysSettings";
import { ContractTemplateSettings } from "@/components/settings/ContractTemplateSettings";
import { GoogleCalendarSettings } from "@/components/settings/GoogleCalendarSettings";
import { BackupSettings } from "@/components/settings/BackupSettings";

const TABS = [
  { id: "conta", label: "Conta", icon: UserRound },
  { id: "valores", label: "Valores", icon: Banknote },
  { id: "feriados", label: "Feriados", icon: CalendarCog },
  { id: "contrato", label: "Contrato", icon: FileText },
  { id: "google", label: "Google Agenda", icon: CalendarSync },
  { id: "backup", label: "Backup", icon: DatabaseBackup },
  { id: "aparencia", label: "Aparência", icon: Palette },
] as const;
type TabId = (typeof TABS)[number]["id"];

const UPCOMING = [
  { icon: BellRing, title: "Notificações", text: "Ativar no celular e testar", stage: 8 },
];

function Section({ icon: Icon, title, children }: { icon: typeof UserRound; title: string; children: React.ReactNode }) {
  return (
    <section className="glass rounded-[26px] p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-gold/10 text-gold-soft">
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </div>
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default function Settings() {
  const { profile, refreshProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get("aba")) ? params.get("aba") : params.get("google") ? "google" : "conta") as TabId;
  const setTab = (id: TabId) => setParams(id === "conta" ? {} : { aba: id }, { replace: true });
  const [name, setName] = useState(profile?.full_name || "");
  const [saving, setSaving] = useState(false);

  async function saveName() {
    if (!profile) return;
    setSaving(true);
    const { error } = await supabase.from("profiles").update({ full_name: name.trim() }).eq("id", profile.id);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar o nome.");
    await refreshProfile();
    toast.success("Nome atualizado.");
  }

  const changedAt = profile?.password_changed_at
    ? new Date(profile.password_changed_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })
    : null;

  return (
    <>
      <PageHeader title="Configurações" subtitle="Sua conta e as regras do espaço" />

      <div className="no-scrollbar -mx-4 mb-5 overflow-x-auto px-4">
        <div className="glass inline-flex rounded-full p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cn(
                "relative flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[14px] font-semibold transition-colors sm:px-4",
                tab === id ? "text-ink" : "text-foreground/70 hover:text-foreground",
              )}
            >
              {tab === id && (
                <motion.span layoutId="settings-tab" className="glass-gold absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 500, damping: 38 }} />
              )}
              <Icon className="relative hidden h-4 w-4 sm:block" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {tab === "valores" && <div className="space-y-3"><PricesSettings /><ReceiptAiSettings /></div>}
      {tab === "feriados" && <HolidaysSettings />}
      {tab === "contrato" && <ContractTemplateSettings />}
      {tab === "google" && <GoogleCalendarSettings />}
      {tab === "backup" && <BackupSettings />}

      {tab === "conta" && (
      <>
      <div className="grid gap-3 lg:grid-cols-2">
        <Section icon={UserRound} title="Minha conta">
          <div className="space-y-4">
            <label className="block">
              <span className="label mb-2 block">Nome</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
            <label className="block">
              <span className="label mb-2 block">E-mail de acesso</span>
              <input className="field opacity-70" value={profile?.email || ""} readOnly />
            </label>
            <div className="flex items-center justify-between pt-1">
              <span className="text-sm text-muted-foreground">{profile?.role === "owner" ? "Proprietária" : "Administrador"}</span>
              <Button variant="outline" size="sm" onClick={saveName} disabled={saving || !name.trim() || name.trim() === profile?.full_name}>
                {saving && <Loader2 className="animate-spin" />} Salvar nome
              </Button>
            </div>
          </div>
        </Section>

        <Section icon={KeyRound} title="Alterar senha">
          <p className="mb-5 text-sm text-muted-foreground">
            {changedAt ? `Última troca em ${changedAt}.` : "Defina uma senha só sua."}
          </p>
          <ChangePasswordForm onDone={refreshProfile} />
        </Section>
      </div>

      </>
      )}

      {tab === "aparencia" && (
      <div>
        <Section icon={Palette} title="Aparência">
          <p className="mb-4 text-sm text-muted-foreground">Vale para este aparelho. O botão de sol e lua no topo faz a mesma troca.</p>
          <div className="grid grid-cols-2 gap-2 sm:max-w-md">
            {([
              { id: "light", label: "Claro", icon: Sun },
              { id: "dark", label: "Escuro", icon: Moon },
            ] as const).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTheme(id)}
                className={cn(
                  "flex h-14 items-center justify-center gap-2 rounded-2xl border text-[15px] font-semibold transition-all duration-300 ease-liquid",
                  theme === id ? "glass-gold border-transparent" : "border-border bg-tint/[0.03] text-foreground/80 hover:bg-tint/[0.06]",
                )}
              >
                <Icon className="h-[18px] w-[18px]" /> {label}
              </button>
            ))}
          </div>
        </Section>
      </div>
      )}

      {tab === "conta" && (
      <>
      <h3 className="label mb-3 mt-8">Próximas etapas</h3>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {UPCOMING.map(({ icon: Icon, title, text, stage }) => (
          <div key={title} className="surface flex items-start gap-3 rounded-[20px] p-4 opacity-80">
            <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-gold-soft" strokeWidth={1.6} />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-foreground">{title}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{text}</p>
              <p className="mt-2 text-xs font-semibold text-gold-soft/80">Etapa {stage}</p>
            </div>
          </div>
        ))}
      </div>
      </>
      )}
    </>
  );
}
