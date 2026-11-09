import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDemo } from "@/demo/mode";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

let impl: SupabaseClient | null = null;

/** Só a demonstração usa: troca o cliente real por um banco de mentira que vive no navegador. */
export function setSupabaseImpl(client: unknown) {
  impl = client as SupabaseClient;
}

function current(): SupabaseClient {
  if (impl) return impl;
  // Na demonstração nunca se cria o cliente real: nada pode chegar ao banco de verdade.
  if (isDemo()) throw new Error("Demonstração ainda não iniciada.");
  impl = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: localStorage,
      persistSession: true,
      autoRefreshToken: true,
      storageKey: "maljj-auth",
    },
  });
  return impl;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_t, key) {
    const c = current();
    const v = Reflect.get(c, key);
    return typeof v === "function" ? v.bind(c) : v;
  },
});
