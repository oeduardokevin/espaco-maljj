import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] font-medium tracking-wide transition-[transform,background-color,box-shadow,opacity] duration-300 ease-liquid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0 active:scale-[0.96]",
  {
    variants: {
      variant: {
        // Dourado com brilho de vidro — ação principal da tela.
        default: "glass-gold font-semibold hover:brightness-110",
        destructive: "bg-destructive/90 text-destructive-foreground hover:bg-destructive",
        // Vidro claro — ação secundária.
        outline: "glass text-foreground hover:bg-white/[0.08]",
        secondary: "bg-white/[0.06] text-foreground hover:bg-white/[0.1]",
        ghost: "text-foreground/80 hover:bg-white/[0.06] hover:text-foreground",
        link: "rounded-md text-gold-soft underline-offset-4 hover:underline",
      },
      size: {
        default: "h-12 px-6",
        sm: "h-10 px-4 text-sm",
        lg: "h-14 px-8 text-base",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };