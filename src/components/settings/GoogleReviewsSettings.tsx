import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/data/queries";
import { googleReviewsUrl, googleWriteReviewUrl, ratingText } from "@/lib/google";
import { dateBR } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { SettingsSection } from "./SettingsSection";

/** Nota e quantidade de avaliações do Google mostradas no site, e o link para pedir avaliação. */
export function GoogleReviewsSettings() {
  const qc = useQueryClient();
  const { data: s } = useSettings();
  const [rating, setRating] = useState("");
  const [count, setCount] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!s) return;
    setRating(s.google_rating != null ? ratingText(s.google_rating) : "");
    setCount(s.google_reviews != null ? String(s.google_reviews) : "");
    setPlaceId(s.google_place_id ?? "");
  }, [s]);
  if (!s) return null;

  async function save() {
    const r = rating.trim() ? Number(rating.replace(",", ".")) : null;
    const n = count.trim() ? Number(count) : null;
    if (r != null && (!(r >= 1) || r > 5)) return toast.error("A nota vai de 1,0 a 5,0.");
    if (n != null && (!Number.isInteger(n) || n < 0)) return toast.error("Quantidade inválida.");
    setSaving(true);
    const { error } = await supabase.from("settings").update({
      google_rating: r, google_reviews: n, google_place_id: placeId.trim() || null, google_reviews_at: todayISO(),
    } as never).eq("id", 1);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar.");
    await qc.invalidateQueries({ queryKey: ["settings"] });
    toast.success("Avaliações atualizadas. O site já mostra os números novos.");
  }

  const pid = placeId.trim();
  const stars = Math.round(Number(rating.replace(",", ".")) || 0);

  return (
    <div className="space-y-3">
      <SettingsSection
        icon={Star}
        title="Avaliações do Google"
        description="A nota e a quantidade aparecem no site (início e etapa “O espaço”) para passar confiança. Confira no Google de vez em quando e atualize aqui."
      >
        <div className="mb-5 flex items-center gap-4 rounded-2xl border border-gold/30 bg-gold/[0.06] p-4">
          <div className="text-center">
            <p className="font-display text-[34px] font-semibold leading-none">{rating || "—"}</p>
            <div className="mt-1 flex gap-0.5 text-gold-soft">
              {Array.from({ length: 5 }).map((_, i) => <Star key={i} className={i < stars ? "h-3.5 w-3.5 fill-current" : "h-3.5 w-3.5 opacity-30"} />)}
            </div>
          </div>
          <div className="min-w-0 text-[13.5px]">
            <p className="font-bold">{count ? `${count} avaliações no Google` : "Sem número definido"}</p>
            <p className="text-muted-foreground">{s.google_reviews_at ? `Atualizado em ${dateBR(s.google_reviews_at)}` : "Ainda não atualizado"}</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label mb-2 block">Nota (de 1,0 a 5,0)</span>
            <input className="field tabular" inputMode="decimal" placeholder="5,0" value={rating} onChange={(e) => setRating(e.target.value.replace(/[^\d.,]/g, "").slice(0, 3))} />
          </label>
          <label className="block">
            <span className="label mb-2 block">Quantidade de avaliações</span>
            <input className="field tabular" inputMode="numeric" placeholder="83" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </label>
          <label className="block sm:col-span-2">
            <span className="label mb-2 block">Código do perfil no Google (Place ID)</span>
            <input className="field font-mono text-[13px]" value={placeId} onChange={(e) => setPlaceId(e.target.value.trim())} placeholder="ChIJ…" />
            <span className="mt-1.5 block text-[12.5px] text-muted-foreground">Já vem preenchido com o perfil do Espaço Maljj. Só mude se o perfil do Google for outro.</span>
          </label>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="animate-spin" />} Salvar</Button>
          {pid && (
            <>
              <Button variant="outline" asChild><a href={googleReviewsUrl(pid)} target="_blank" rel="noreferrer"><ExternalLink /> Ver no Google</a></Button>
              <Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(googleWriteReviewUrl(pid)); toast.success("Link copiado."); } catch { toast.error("Não foi possível copiar."); } }}>
                <Copy /> Copiar link para avaliar
              </Button>
            </>
          )}
        </div>
      </SettingsSection>

      <SettingsSection icon={Star} title="Como pedir avaliações" description="O sistema lembra de pedir depois de cada festa.">
        <ul className="space-y-2 text-[14px] text-muted-foreground">
          <li>• No dia seguinte à festa, aparece em <b className="text-foreground">Para fazer hoje</b>: “festa recente: peça a avaliação”.</li>
          <li>• Na ficha e no card da agenda, o botão <b className="text-foreground">Pedir avaliação no Google</b> abre o WhatsApp da cliente com a mensagem e o link prontos.</li>
          <li>• No link do contrato, depois da festa, a cliente também vê um convite para avaliar.</li>
        </ul>
      </SettingsSection>
    </div>
  );
}
