import { useState } from "react";
import { Loader2, KeyRound, UserRound, Palette, Sun, Moon, CalendarCog, Banknote, FileText, BellRing, CalendarSync, DatabaseBackup } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

const UPCOMING = [
  { icon: Banknote, title: "Valores e adicionais", text: "Diária, fim de semana/feriado, gás, fliperama, pacotes", stage: 2 },
  { icon: CalendarCog, title: "Feriados", text: "Nacionais automáticos + estaduais e municipais", stage: 2 },
  { icon: FileText, title: "Modelo do contrato e regras", text: "Importar modelo novo, editar cláusulas", stage: 4 },
  { icon: CalendarSync, title: "Google Agenda", text: "Conexão, alerta de desconexão e reconectar", stage: 6 },
  { icon: DatabaseBackup, title: "Backup", text: "Automático a cada 15 dias + gerar agora", stage: 7 },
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
  );
}
