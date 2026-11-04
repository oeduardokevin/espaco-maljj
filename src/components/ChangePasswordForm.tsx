import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PasswordField, StrengthBar, passwordStrength } from "@/components/PasswordField";
import { authErrorMessage } from "@/lib/authErrors";

/**
 * Troca de senha (usada no primeiro acesso e em Configurações).
 * Depois que o Auth aceita a senha nova, marca no perfil que a troca foi feita.
 */
export function ChangePasswordForm({
  fullName, submitLabel = "Salvar nova senha", onDone,
}: { fullName?: string; submitLabel?: string; onDone?: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strongEnough = passwordStrength(pw).score >= 2;
  const matches = pw.length > 0 && pw === pw2;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!strongEnough) return setError("Use pelo menos 8 caracteres, com letras e números.");
    if (!matches) return setError("As duas senhas não estão iguais.");
    setSaving(true);
    try {
      const { error: upErr } = await supabase.auth.updateUser({ password: pw });
      if (upErr) throw upErr;
      const { error: rpcErr } = await supabase.rpc("mark_password_changed", { p_full_name: fullName ?? null });
      if (rpcErr) throw rpcErr;
      setPw(""); setPw2("");
      toast.success("Senha alterada.");
      onDone?.();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="label mb-2 block">Nova senha</span>
        <PasswordField value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" placeholder="Mínimo 8 caracteres" />
        <StrengthBar value={pw} />
      </label>
      <label className="block">
        <span className="label mb-2 block">Repita a nova senha</span>
        <PasswordField value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </label>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" className="w-full" disabled={saving || !pw || !pw2}>
        {saving && <Loader2 className="animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
