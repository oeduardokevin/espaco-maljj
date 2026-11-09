import { setSupabaseImpl } from "@/integrations/supabase/client";
import { VENUE } from "@/lib/venue";
import { createDemoClient } from "./engine";

/** Liga o banco de mentira e troca os dados fixos do espaço por dados de exemplo. */
export function installDemo() {
  setSupabaseImpl(createDemoClient() as never);
  Object.assign(VENUE as Record<string, string>, {
    legalName: "Espaço de Exemplo LTDA",
    cnpj: "12.345.678/0001-95",
    whatsapp: "5531900000000",
    whatsappLabel: "(31) 90000-0000",
  });
  document.title = "Demonstração · Espaço Maljj";
  const m = document.createElement("meta");
  m.name = "robots";
  m.content = "noindex, nofollow";
  document.head.appendChild(m);
}
