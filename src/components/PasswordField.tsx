import { forwardRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = React.InputHTMLAttributes<HTMLInputElement>;

export const PasswordField = forwardRef<HTMLInputElement, Props>(({ className, ...props }, ref) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input ref={ref} type={show ? "text" : "password"} className={cn("field pr-12", className)} {...props} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
        aria-label={show ? "Esconder senha" : "Mostrar senha"}
        tabIndex={-1}
      >
        {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
      </button>
    </div>
  );
});
PasswordField.displayName = "PasswordField";

/** Força simples: comprimento + variedade. Só orienta, quem decide é o Supabase. */
export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[a-zA-Z]/.test(pw) && /\d/.test(pw)) s++;
  if (pw.length >= 12 || /[^a-zA-Z0-9]/.test(pw)) s++;
  const labels = ["Muito curta", "Fraca", "Boa", "Forte"];
  return { score: s as 0 | 1 | 2 | 3, label: labels[s] };
}

export function StrengthBar({ value }: { value: string }) {
  const { score, label } = passwordStrength(value);
  if (!value) return null;
  return (
    <div className="mt-2 flex items-center gap-3">
      <div className="flex flex-1 gap-1.5">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors duration-500",
              score >= i ? (score === 1 ? "bg-destructive/80" : score === 2 ? "bg-gold/80" : "bg-success/80") : "bg-white/10",
            )}
          />
        ))}
      </div>
      <span className="w-20 text-right text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
