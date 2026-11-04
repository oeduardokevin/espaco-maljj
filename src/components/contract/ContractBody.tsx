import { useMemo } from "react";
import { parseContract } from "@/lib/contractText";
import { cn } from "@/lib/utils";

/** Texto do contrato formatado para leitura (mesma marcação usada no PDF). */
export function ContractBody({ body, className }: { body: string; className?: string }) {
  const blocks = useMemo(() => parseContract(body), [body]);
  return (
    <div className={cn("space-y-3 text-[15px] leading-relaxed text-foreground/90", className)}>
      {blocks.map((b, i) => {
        if (b.type === "title")
          return <h2 key={i} className={cn("text-center text-[17px] font-bold tracking-tight text-foreground", i > 0 && "pt-6")}>{b.text}</h2>;
        if (b.type === "clause") return <h3 key={i} className="pt-3 text-[15px] font-bold text-foreground">{b.text}</h3>;
        if (b.type === "list")
          return (
            <ul key={i} className="list-disc space-y-1 pl-5 marker:text-gold">
              {b.items.map((it, j) => <li key={j}>{it}</li>)}
            </ul>
          );
        return <p key={i}>{b.text}</p>;
      })}
    </div>
  );
}
