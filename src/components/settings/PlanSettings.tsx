import { Check, CreditCard, ExternalLink, QrCode, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { brl } from "@/lib/format";
import { SettingsSection } from "./SettingsSection";

/**
 * Assinatura do sistema (FestCore Elite), cobrada pela Stripe da FestCore.
 * Os links são públicos (páginas de pagamento da Stripe), não são chaves secretas.
 */
const PLANS = [
  {
    id: "mensal",
    label: "Mensal",
    price: 119,
    per: "por mês",
    note: "Vencimento todo dia 15",
    url: "https://buy.stripe.com/8x2bJ0cCMgqpcni3hkeQM00",
    best: false,
  },
  {
    id: "anual",
    label: "Anual",
    price: 1190,
    per: "por ano",
    note: `Sai por ${brl(1190 / 12)} ao mês · economia de ${brl(119 * 12 - 1190)} no ano`,
    url: "https://buy.stripe.com/5kQ5kCeKUfml5YU3hkeQM01",
    best: true,
  },
];

export function PlanSettings() {
  return (
    <div className="space-y-3">
      <SettingsSection icon={CreditCard} title="FestCore Elite" description="O plano do sistema do Espaço Maljj: site de reservas, contratos, agenda, financeiro, avisos e a Arena.">
        <div className="grid gap-3 sm:grid-cols-2">
          {PLANS.map((p) => (
            <div key={p.id} className={p.best ? "relative rounded-2xl p-5 ring-2 ring-inset ring-gold/60 bg-gold/[0.06]" : "relative rounded-2xl p-5 ring-1 ring-inset ring-border"}>
              {p.best && <span className="absolute -top-2.5 right-4 rounded-full bg-gold px-2.5 py-0.5 text-[11.5px] font-bold text-ink">Mais vantajoso</span>}
              <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">{p.label}</p>
              <p className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-display text-[32px] leading-none tabular">{brl(p.price).replace(",00", "")}</span>
                <span className="text-[14px] text-muted-foreground">{p.per}</span>
              </p>
              <p className="mt-2 min-h-[38px] text-[13px] leading-snug text-muted-foreground">{p.note}</p>
              <Button asChild size="lg" variant={p.best ? "default" : "outline"} className="mt-3 w-full">
                <a href={p.url} target="_blank" rel="noreferrer">Assinar {p.label.toLowerCase()} <ExternalLink /></a>
              </Button>
            </div>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection icon={ShieldCheck} title="Como funciona o pagamento" description="A página de pagamento é da Stripe, segura. O sistema não guarda dados de cartão nem do banco.">
        <ul className="space-y-3 text-[14px] leading-relaxed">
          <li className="flex gap-3">
            <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-gold-soft" />
            <span><b>Pix Automático:</b> autorize uma única vez no aplicativo do banco. Depois, a mensalidade cai sozinha. O banco avisa 3 dias antes de cada cobrança, com o valor.</span>
          </li>
          <li className="flex gap-3">
            <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-gold-soft" />
            <span><b>Cartão de crédito:</b> cobrado automaticamente, sem precisar fazer nada.</span>
          </li>
          <li className="flex gap-3">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            <span>O <b>vencimento do plano mensal é todo dia 15</b>. Se assinar em outro dia, a data é ajustada para o dia 15 logo depois da assinatura.</span>
          </li>
          <li className="flex gap-3">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            <span>Na página, preencha o <b>nome da empresa e o CNPJ</b> do Espaço Maljj e um e-mail que vocês leiam: é para lá que vão os recibos.</span>
          </li>
        </ul>
      </SettingsSection>
    </div>
  );
}
