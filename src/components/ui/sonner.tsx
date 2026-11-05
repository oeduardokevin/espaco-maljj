import { Toaster as Sonner, toast } from "sonner";
import { useTheme } from "@/hooks/useTheme";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** Avisos curtos em vidro, no topo no celular e no canto no computador. */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme();
  return (
  <Sonner
    theme={theme}
    position="top-center"
    offset="calc(var(--safe-top, 0px) + 84px)"
    mobileOffset={{ top: "calc(var(--safe-top, 0px) + 80px)", left: "16px", right: "16px" }}
    className="toaster group"
    toastOptions={{
      classNames: {
        toast:
          "group toast glass-strong !rounded-2xl !border-0 !text-foreground !font-sans !text-[15px] !shadow-none !px-4 !py-3.5",
        description: "!text-muted-foreground",
        actionButton: "!bg-gold !text-ink !rounded-full",
        cancelButton: "!bg-tint/10 !text-foreground !rounded-full",
        success: "[&_[data-icon]]:!text-success",
        error: "[&_[data-icon]]:!text-destructive",
      },
    }}
    {...props}
  />
  );
};

export { Toaster, toast };
