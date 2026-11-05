import { forwardRef } from "react";
import { maskMoney } from "@/lib/masks";
import { cn } from "@/lib/utils";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (masked: string) => void;
};

/** Campo de valor em reais com máscara ao digitar ("R$ 1.234,56"). */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(({ value, onChange, className, ...props }, ref) => (
  <div className="relative">
    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-muted-foreground">R$</span>
    <input
      ref={ref}
      {...props}
      className={cn("field pl-11 tabular", className)}
      inputMode="numeric"
      value={value}
      placeholder={props.placeholder ?? "0,00"}
      onChange={(e) => onChange(maskMoney(e.target.value))}
    />
  </div>
));
MoneyInput.displayName = "MoneyInput";
