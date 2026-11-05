import { parseContract } from "./contractText";

export interface ContractPdfInput {
  number: number;
  body: string;
  token: string;
  signed_at: string | null;
  signer_name: string | null;
  signer_cpf: string | null;
  signature_png: string | null;
  signer_ip: string | null;
}

const GOLD: [number, number, number] = [198, 156, 56];
const INK: [number, number, number] = [28, 25, 21];
const MUTED: [number, number, number] = [110, 102, 92];

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = () => res(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

const fmtCpf = (c?: string | null) => {
  const d = (c || "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c || "";
};

/** Gera o PDF do contrato (assinado ou não) e devolve o arquivo. */
export async function buildContractPdf(c: ContractPdfInput): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, H = 297, M = 18, CW = W - M * 2;
  let y = M;
  const logo = await toDataUrl("/brand/logo-maljj-pdf.png");

  const footer = () => {
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.3); doc.line(M, H - 16, W - M, H - 16);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text("Espaço MALJJ LTDA · CNPJ 46.941.905/0001-67 · Rua Pão de Açúcar, 70, Botafogo, Justinópolis – Ribeirão das Neves/MG · (31) 99813-5312", W / 2, H - 11, { align: "center" });
  };
  const header = (first: boolean) => {
    if (logo) {
      const lw = first ? 62 : 38; const lh = lw / 3.047;
      doc.addImage(logo, "PNG", (W - lw) / 2, M - 6, lw, lh);
      y = M - 6 + lh + 4;
    }
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.5); doc.line(M + 40, y, W - M - 40, y);
    y += 7;
  };
  const ensure = (h: number) => {
    if (y + h > H - 22) { footer(); doc.addPage(); y = M; header(false); }
  };

  header(true);
  for (const b of parseContract(c.body)) {
    if (b.type === "title") {
      ensure(14);
      if (y > 40) y += 3;
      doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(...INK);
      for (const l of doc.splitTextToSize(b.text, CW)) { doc.text(l, W / 2, y, { align: "center" }); y += 6; }
      y += 2;
    } else if (b.type === "clause") {
      ensure(12); y += 2;
      doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...INK);
      for (const l of doc.splitTextToSize(b.text, CW)) { doc.text(l, M, y); y += 5.2; }
      y += 1;
    } else if (b.type === "list") {
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...INK);
      for (const it of b.items) {
        const lines = doc.splitTextToSize(it, CW - 6);
        ensure(lines.length * 4.8);
        doc.setFillColor(...GOLD); doc.circle(M + 1.6, y - 1.2, 0.7, "F");
        for (const l of lines) { doc.text(l, M + 5, y); y += 4.8; }
      }
      y += 1.5;
    } else {
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...INK);
      const lines = doc.splitTextToSize(b.text, CW);
      ensure(lines.length * 4.8);
      for (const l of lines) { doc.text(l, M, y); y += 4.8; }
      y += 2.4;
    }
  }

  // Assinaturas
  ensure(70); y += 6;
  const colW = (CW - 12) / 2;
  const sigTop = y;
  if (c.signature_png) {
    try { doc.addImage(c.signature_png, "PNG", M + 4, sigTop, colW - 8, 24); } catch { /* imagem inválida */ }
  }
  y = sigTop + 27;
  doc.setDrawColor(...INK); doc.setLineWidth(0.3);
  doc.line(M, y, M + colW, y); doc.line(M + colW + 12, y, W - M, y);
  doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(...INK);
  doc.text(c.signer_name || "Locatário(a)", M, y + 5);
  doc.text("Espaço MALJJ LTDA (Locadora)", M + colW + 12, y + 5);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  if (c.signer_cpf) doc.text(`CPF ${fmtCpf(c.signer_cpf)}`, M, y + 9.5);
  doc.text("CNPJ 46.941.905/0001-67", M + colW + 12, y + 9.5);
  y += 17;

  // Registro da assinatura eletrônica
  ensure(26);
  doc.setFillColor(248, 244, 234); doc.setDrawColor(...GOLD);
  doc.roundedRect(M, y, CW, 20, 2, 2, "FD");
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...INK);
  doc.text(c.signed_at ? "Assinado eletronicamente" : "Aguardando assinatura do(a) locatário(a)", M + 4, y + 6);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  const when = c.signed_at
    ? new Date(c.signed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : null;
  const info = [
    `Contrato nº ${String(c.number).padStart(4, "0")}`,
    when ? `Data e hora: ${when} (horário de Brasília)` : null,
    c.signer_ip ? `IP: ${c.signer_ip}` : null,
    `Código de verificação: ${c.token.slice(0, 10).toUpperCase()}`,
  ].filter(Boolean).join("  ·  ");
  doc.text(doc.splitTextToSize(info, CW - 8), M + 4, y + 11.5);
  footer();

  // numeração das páginas
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`Página ${i} de ${n}`, W - M, H - 6, { align: "right" });
  }
  return doc.output("blob");
}

export async function downloadContractPdf(c: ContractPdfInput, clientName?: string) {
  const blob = await buildContractPdf(c);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  // Sem acentos: o Chrome troca nomes com "ç"/"ã" por "download".
  a.download = `Contrato ${String(c.number).padStart(4, "0")} - ${clientName || c.signer_name || "Espaco Maljj"}.pdf`.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
