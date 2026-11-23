import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Loader2, KeyRound, UserRound, Palette, Sun, Moon, CalendarCog, Banknote, FileText, BellRing, CalendarSync, DatabaseBackup, Compass, PlayCircle, MonitorSmartphone, ChevronLeft, ChevronRight, CreditCard, Star, Settings as SettingsIcon } from "lucide-react";
import { ToneIcon } from "@/components/kit";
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
import { NotificationSettings } from "@/components/settings/NotificationSettings";
import { GoogleReviewsSettings } from "@/components/settings/GoogleReviewsSettings";
import { PlanSettings } from "@/components/settings/PlanSettings";
import { openTour } from "@/components/onboarding/tour";

const TABS = [
  { id: "conta", label: "Minha conta", icon: UserRound, group: "Conta", hint: "Nome, senha e apresentação" },
  { id: "aparencia", label: "Aparência", icon: Palette, group: "Conta", hint: "Tema claro ou escuro" },
  { id: "plano", label: "Plano do sistema", icon: CreditCard, group: "Conta", hint: "Assinatura FestCore: Pix Automático ou cartão" },
  { id: "valores", label: "Valores e Pix", icon: Banknote, group: "Espaço", hint: "Diárias, adicionais, sinal e chave Pix" },
  { id: "feriados", label: "Feriados", icon: CalendarCog, group: "Espaço", hint: "Cobrados como fim de semana" },
  { id: "contrato", label: "Modelo de contrato", icon: FileText, group: "Espaço", hint: "Texto e campos automáticos" },
  { id: "avaliacoes", label: "Avaliações do Google", icon: Star, group: "Espaço", hint: "Nota no site e pedidos de avaliação" },
  { id: "google", label: "Google Agenda", icon: CalendarSync, group: "Integrações", hint: "Reservas no celular" },
  { id: "backup", label: "Backup", icon: DatabaseBackup, group: "Integrações", hint: "Cópia semanal no Drive" },
  { id: "avisos", label: "Notificações", icon: BellRing, group: "Avisos", hint: "Celular, computador e testes" },
] as const;
const GROUPS = ["Conta", "Espaço", "Integrações", "Avisos"] as const;
type TabId = (typeof TABS)[number]["id"];



function Section({ icon: Icon, title, children }: { icon: typeof UserRound; title: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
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
  const explicit = TABS.some((t) => t.id === params.get("aba")) ? (params.get("aba") as TabId) : params.get("google") ? "google" : null;
  const tab = (explicit ?? "conta") as TabId;
  const setTab = (id: TabId) => setParams({ aba: id }, { replace: false });
  const current = TABS.find((t) => t.id === tab)!;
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
      <PageHeader title="Configurações" icon={SettingsIcon} tone="espresso" subtitle="Tudo o que define como o Espaço Maljj funciona, organizado por assunto" />

      {/* Celular: lista de assuntos (quando nenhum foi escolhido) */}
      {!explicit && (
        <div className="space-y-5 lg:hidden">
          {GROUPS.map((g) => (
            <div key={g}>
              <p className="mb-2 px-1 text-[11.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{g}</p>
              <div className="card divide-y divide-border overflow-hidden">
                {TABS.filter((t) => t.group === g).map((t) => (
                  <button key={t.id} onClick={() => setTab(t.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-gold/[0.04]">
                    <ToneIcon icon={t.icon} tone="gold" size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{t.label}</span>
                      <span className="block truncate text-[12.5px] text-muted-foreground">{t.hint}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={cn("gap-6 lg:grid lg:grid-cols-[250px_minmax(0,1fr)]", !explicit && "hidden lg:grid")}>
        {/* Computador: menu de assuntos fixo ao lado */}
        <nav className="hidden lg:block">
          <div className="sticky top-[84px] isolate space-y-5">
            {GROUPS.map((g) => (
              <div key={g}>
                <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{g}</p>
                <div className="space-y-0.5">
                  {TABS.filter((t) => t.group === g).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      onClick={() => setTab(id)}
                      className={cn("relative flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[14px] font-semibold transition-colors", tab === id ? "text-foreground" : "text-foreground/65 hover:bg-tint/[0.04] hover:text-foreground")}
                    >
                      {tab === id && <motion.span layoutId="settings-nav" className="absolute inset-0 z-0 rounded-xl border border-border bg-surface shadow-card" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                      <Icon className={cn("relative z-10 h-[17px] w-[17px]", tab === id ? "text-gold-soft" : "")} strokeWidth={1.8} />
                      <span className="relative z-10">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0">
          {/* Celular: voltar para a lista */}
          <button onClick={() => setParams({}, { replace: false })} className="mb-3 inline-flex items-center gap-1 rounded-full px-1 py-1 text-[14px] font-semibold text-gold-soft lg:hidden">
            <ChevronLeft className="h-4 w-4" /> Configurações
          </button>
          <div className="mb-4 flex items-center gap-3">
            <ToneIcon icon={current.icon} tone="gold" />
            <div>
              <h2 className="text-[20px] font-bold leading-tight tracking-tight">{current.label}</h2>
              <p className="text-[13px] text-muted-foreground">{current.hint}</p>
            </div>
          </div>
      {tab === "valores" && <div className="space-y-3"><PricesSettings /><ReceiptAiSettings /></div>}
      {tab === "feriados" && <HolidaysSettings />}
      {tab === "contrato" && <ContractTemplateSettings />}
      {tab === "avaliacoes" && <GoogleReviewsSettings />}
      {tab === "google" && <GoogleCalendarSettings />}
      {tab === "backup" && <BackupSettings />}
      {tab === "avisos" && <NotificationSettings />}
      {tab === "plano" && <PlanSettings />}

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

      <div className="mt-3">
        <Section icon={Compass} title="Apresentação do sistema">
          <p className="mb-4 text-sm text-muted-foreground">
            O passo a passo que aparece no primeiro acesso: o que cada área faz, como instalar o app no celular e como permitir as notificações.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openTour()}><PlayCircle /> Ver apresentação</Button>
            <Button variant="ghost" onClick={() => openTour("instalar")}><MonitorSmartphone /> Como instalar no celular</Button>
          </div>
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


        </div>
      </div>
    </>
  );
}
