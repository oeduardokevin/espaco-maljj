import { AnimatePresence, motion } from "framer-motion";
import { UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCpf, formatPhone } from "@/lib/format";
import type { DupMatch } from "@/lib/duplicates";

const join = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}` : a[0]);

/** Aviso "esse cliente já está cadastrado" com o botão para usar o cadastro existente. */
export function DuplicateHint({ match, action, onUse }: { match: DupMatch | null; action: string; onUse: () => void }) {
  return (
    <AnimatePresence initial={false}>
      {match && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden"
        >
          <div className="flex flex-col gap-3 rounded-2xl border border-gold/35 bg-gold/[0.08] p-4 sm:flex-row sm:items-center">
            <UserCheck className="hidden h-5 w-5 shrink-0 text-gold-soft sm:block" />
            <div className="min-w-0 flex-1 text-[13.5px]">
              <p className="font-semibold">Esse cliente já está cadastrado ({join(match.by)} igual)</p>
              <p className="truncate text-muted-foreground">
                {match.client.name}
                {match.client.cpf ? ` · ${formatCpf(match.client.cpf)}` : ""}
                {match.client.phone ? ` · ${formatPhone(match.client.phone)}` : ""}
              </p>
            </div>
            <Button size="sm" onClick={onUse} className="shrink-0">{action}</Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
