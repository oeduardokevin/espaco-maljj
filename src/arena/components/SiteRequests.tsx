import { toast } from "sonner";
import { Check, FileCheck2, Globe, Hourglass, Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { brl, waLink } from "@/lib/format";
import { hLabel } from "../data";
import { bookingName, friendlyError, hhmm, openReceipt, useSiteRequests, useUpdateBooking, type Booking } from "../agendaData";

const when = (b: Booking) =>
  `${new Date(b.date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "")} · ${hLabel(hhmm(b.start_time))}–${hLabel(hhmm(b.end_time))}`;
const hm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Pedidos que chegaram pelo site: conferir o comprovante e confirmar. Some quando não há nada. */
export function SiteRequests() {
  const { data = [] } = useSiteRequests();
  const update = useUpdateBooking();
  if (!data.length) return null;
  const withReceipt = data.filter((b) => b.receipt_path).length;

  async function confirm(b: Booking) {
    try {
      await update.mutateAsync({ id: b.id, payment_status: "pago", paid_amount: b.price, payment_method: "pix" });
      toast.success("Reserva confirmada. O cliente já vê na página dele.");
      const msg = `Olá, ${b.client?.name.split(" ")[0] ?? ""}! Aqui é da Arena Maljj. Recebemos seu Pix: sua reserva de ${when(b)} está confirmada. Bom jogo!`;
      const wa = waLink(b.client?.phone, msg);
      if (wa) window.open(wa, "_blank", "noopener");
    } catch (e) { toast.error(friendlyError(e)); }
  }

  return (
    <section className="card overflow-hidden">
      <header className="flex items-center gap-2.5 border-b border-border px-5 py-4 sm:px-6">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold text-ink"><Globe className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-bold leading-tight">Pedidos do site</h2>
          <p className="text-[13px] text-muted-foreground">{withReceipt ? `${withReceipt} com comprovante para conferir` : "Aguardando o Pix dos clientes"}</p>
        </div>
      </header>
      <ul className="divide-y divide-border">
        {data.map((b) => {
          const wa = waLink(b.client?.phone, `Olá, ${b.client?.name.split(" ")[0] ?? ""}! Aqui é da Arena Maljj, sobre sua reserva de ${when(b)}.`);
          return (
            <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
              <span className={b.receipt_path ? "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold/15 text-gold-soft" : "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-tint/[0.06] text-muted-foreground"}>
                {b.receipt_path ? <FileCheck2 className="h-4 w-4" /> : <Hourglass className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{bookingName(b)}</span>
                <span className="block truncate text-[13px] text-muted-foreground first-letter:uppercase">
                  {when(b)} · {b.receipt_path ? "comprovante enviado" : b.hold_until ? `aguardando Pix até ${hm(b.hold_until)}` : "aguardando Pix"}
                </span>
              </span>
              <span className="font-bold tabular">{brl(b.price)}</span>
              <div className="flex items-center gap-1">
                {wa && <a href={wa} target="_blank" rel="noreferrer" className="grid h-9 w-9 place-items-center rounded-full text-success hover:bg-success/10" aria-label="WhatsApp do cliente"><MessageCircle className="h-4 w-4" /></a>}
                {b.receipt_path && <Button size="sm" variant="outline" className="h-9" onClick={() => openReceipt(b.receipt_path!).catch(() => toast.error("Não foi possível abrir o comprovante."))}>Comprovante</Button>}
                <Button size="sm" className="h-9" disabled={update.isPending} onClick={() => confirm(b)}>{update.isPending ? <Loader2 className="animate-spin" /> : <Check />} Confirmar</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
