/** Mensagens do Supabase Auth em português claro. */
export function authErrorMessage(err: unknown): string {
  const msg = (err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err ?? "")).toLowerCase();
  if (!msg) return "Algo deu errado. Tente de novo.";
  if (msg.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (msg.includes("email not confirmed")) return "Este e-mail ainda não foi confirmado.";
  if (msg.includes("should be different")) return "A nova senha precisa ser diferente da atual.";
  if (msg.includes("password should be at least") || msg.includes("weak")) return "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.";
  if (msg.includes("rate limit") || msg.includes("too many")) return "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.";
  if (msg.includes("failed to fetch") || msg.includes("network")) return "Sem conexão com o servidor. Verifique a internet.";
  if (msg.includes("reauthentication")) return "Por segurança, saia e entre de novo antes de trocar a senha.";
  return "Algo deu errado. Tente de novo.";
}
