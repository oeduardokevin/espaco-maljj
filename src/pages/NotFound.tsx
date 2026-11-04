import { Link } from "react-router-dom";
import { Ambient } from "@/components/brand/Ambient";
import { Mark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
      <Ambient intensity={0.6} />
      <Mark className="h-12 w-auto opacity-90" />
      <h1 className="mt-6 font-display text-[34px] tracking-wide">Página não encontrada</h1>
      <p className="mt-2 text-muted-foreground">O endereço pode ter mudado.</p>
      <Button asChild variant="outline" className="mt-8"><Link to="/">Ir para o início</Link></Button>
    </div>
  );
}
