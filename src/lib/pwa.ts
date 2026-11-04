/** App aberto pelo ícone da tela inicial (iPhone/Android). */
export function isStandalonePWA(): boolean {
  try {
    return (
      ("standalone" in window.navigator && (window.navigator as { standalone?: boolean }).standalone === true) ||
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches
    );
  } catch {
    return false;
  }
}
