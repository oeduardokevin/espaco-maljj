// PDF de todas as datas reservadas (para o backup). Mesmo visual dos relatórios do painel, sem logo.
import { jsPDF } from "npm:jspdf@2.5.2";

const GOLD: [number, number, number] = [198, 156, 56];
const INK: [number, number, number] = [28, 25, 21];
const MUTED: [number, number, number] = [110, 102, 92];

export type Col = { h: string; w: number; align?: "left" | "right"; bold?: boolean };

export function tablePdf(title: string, subtitle: string, cols: Col[], rows: string[][], total?: string[]): Uint8Array {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
  const ws = cols.map((c) => (c.w * (W - 2 * M)) / cols.reduce((t, x) => t + x.w, 0));
  let y = M;

  const head = () => {
    y = M;
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...GOLD);
    doc.text("espaço maljj", M, y + 4);
    doc.setFontSize(12); doc.setTextColor(...INK);
    doc.text(title, W - M, y + 3, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...MUTED);
    doc.text(subtitle, W - M, y + 8, { align: "right" });
    y += 13;
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.5); doc.line(M, y - 2, W - M, y - 2);
    doc.setFillColor(...INK); doc.rect(M, y, W - 2 * M, 7, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(255, 255, 255);
    let x = M;
    cols.forEach((c, i) => { doc.text(c.h, c.align === "right" ? x + ws[i] - 1.8 : x + 1.8, y + 4.7, { align: c.align === "right" ? "right" : "left" }); x += ws[i]; });
    y += 7;
  };
  head();
  doc.setFontSize(8.2);
  rows.forEach((r, ri) => {
    const cells = r.map((v, i) => doc.splitTextToSize(v ?? "", ws[i] - 3.6) as string[]);
    const h = Math.max(...cells.map((c) => c.length)) * 3.6 + 2.6;
    if (y + h > H - 14) { doc.addPage(); head(); }
    if (ri % 2 === 1) { doc.setFillColor(249, 246, 239); doc.rect(M, y, W - 2 * M, h, "F"); }
    let x = M;
    cells.forEach((lines, i) => {
      doc.setFont("helvetica", cols[i].bold ? "bold" : "normal"); doc.setFontSize(8.2); doc.setTextColor(...INK);
      lines.forEach((l, li) => doc.text(l, cols[i].align === "right" ? x + ws[i] - 1.8 : x + 1.8, y + 3.9 + li * 3.6, { align: cols[i].align === "right" ? "right" : "left" }));
      x += ws[i];
    });
    y += h;
  });
  if (total) {
    if (y + 9 > H - 14) { doc.addPage(); head(); }
    doc.setFillColor(248, 241, 222); doc.rect(M, y, W - 2 * M, 8, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...INK);
    let x = M;
    total.forEach((v, i) => { if (v) doc.text(v, cols[i].align === "right" ? x + ws[i] - 1.8 : x + 1.8, y + 5.4, { align: cols[i].align === "right" ? "right" : "left" }); x += ws[i]; });
  }
  const n = doc.getNumberOfPages();
  const stamp = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text(`Espaço MALJJ LTDA · backup gerado em ${stamp}`, M, H - 6);
    doc.text(`Página ${i} de ${n}`, W - M, H - 6, { align: "right" });
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
