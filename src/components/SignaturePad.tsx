import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Eraser } from "lucide-react";

export interface SignaturePadHandle {
  isEmpty: () => boolean;
  toDataURL: () => string;
  clear: () => void;
}

/**
 * Quadro para a rubrica (dedo, caneta ou mouse). O traço é sempre escuro sobre
 * fundo claro, para sair igual no PDF em qualquer tema. Exporta PNG recortado.
 */
export const SignaturePad = forwardRef<SignaturePadHandle, { onChange?: (empty: boolean) => void }>(({ onChange }, ref) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  const setup = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    c.width = r.width * dpr;
    c.height = r.height * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#141210";
    ctx.lineWidth = 2.4;
  }, []);

  useEffect(() => {
    setup();
    const onResize = () => { if (empty) setup(); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [setup, empty]);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
    const ctx = canvas.current!.getContext("2d")!;
    ctx.beginPath(); ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2); ctx.fillStyle = "#141210"; ctx.fill();
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e);
    const ctx = canvas.current!.getContext("2d")!;
    const pressure = e.pressure && e.pointerType === "pen" ? 1.2 + e.pressure * 2 : 2.4;
    ctx.lineWidth = pressure;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    const mid = { x: (last.current.x + p.x) / 2, y: (last.current.y + p.y) / 2 };
    ctx.quadraticCurveTo(last.current.x, last.current.y, mid.x, mid.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    if (empty) { setEmpty(false); onChange?.(false); }
  };
  const up = () => { drawing.current = false; last.current = null; };

  const clear = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
    onChange?.(true);
  }, [onChange]);

  useImperativeHandle(ref, () => ({
    isEmpty: () => empty,
    clear,
    toDataURL: () => {
      const c = canvas.current!;
      const ctx = c.getContext("2d")!;
      const { width: w, height: h } = c;
      const data = ctx.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
      }
      if (x1 <= x0 || y1 <= y0) return c.toDataURL("image/png");
      const pad = 12;
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
      const out = document.createElement("canvas");
      const scale = Math.min(1, 900 / (x1 - x0));
      out.width = Math.round((x1 - x0) * scale); out.height = Math.round((y1 - y0) * scale);
      out.getContext("2d")!.drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, out.width, out.height);
      return out.toDataURL("image/png");
    },
  }), [empty, clear]);

  return (
    <div className="relative">
      <canvas
        ref={canvas}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
        className="h-44 w-full touch-none rounded-2xl border-2 border-dashed border-gold/50 bg-[#FDFBF7]"
        aria-label="Quadro para fazer sua rubrica"
      />
      {empty && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-[15px] font-medium text-[#8A7F70]">
          Faça sua rubrica aqui com o dedo
        </span>
      )}
      <div className="pointer-events-none absolute bottom-10 left-6 right-6 border-b border-[#C8BBA3]" />
      {!empty && (
        <button type="button" onClick={clear} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-semibold text-[#3A342C] shadow">
          <Eraser className="h-3.5 w-3.5" /> Limpar
        </button>
      )}
    </div>
  );
});
SignaturePad.displayName = "SignaturePad";
