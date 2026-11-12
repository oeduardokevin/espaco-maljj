import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { rememberPath, signalSystemReady, type SystemId } from "@/lib/systems";

/**
 * Cada sistema chama isto no seu layout:
 *  - aplica o tema do sistema no <html> (janelas e menus abertos por cima também mudam);
 *  - guarda a tela atual como "onde parei";
 *  - avisa a tela de passagem que a primeira tela já está desenhada.
 */
export function useSystemFrame(id: SystemId) {
  const { pathname, search } = useLocation();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("arena", id === "arena");
    root.dataset.system = id;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const prevColor = meta?.content;
    if (meta && id === "arena") meta.content = root.classList.contains("dark") ? "#0b111c" : "#f3ede2";
    return () => {
      if (id === "arena") root.classList.remove("arena");
      if (meta && prevColor) meta.content = prevColor;
    };
  }, [id]);

  useEffect(() => { rememberPath(pathname, search); }, [pathname, search]);

  useEffect(() => {
    // dois quadros: o primeiro desenho já aconteceu quando a tela de passagem sai
    let a = 0, b = 0;
    a = requestAnimationFrame(() => { b = requestAnimationFrame(() => signalSystemReady(id)); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, [id]);
}
