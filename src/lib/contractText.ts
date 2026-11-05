/**
 * O modelo de contrato usa uma marcação simples:
 *   "# "  título   ·   "## " cláusula   ·   "- " item de lista   ·   linha em branco = novo parágrafo
 * Esta função transforma o texto em blocos, usados tanto na tela quanto no PDF.
 */
export type ContractBlock =
  | { type: "title"; text: string }
  | { type: "clause"; text: string }
  | { type: "para"; text: string }
  | { type: "list"; items: string[] };

export function parseContract(body: string): ContractBlock[] {
  const out: ContractBlock[] = [];
  for (const raw of body.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (line.startsWith("# ")) out.push({ type: "title", text: line.slice(2).trim() });
    else if (line.startsWith("## ")) out.push({ type: "clause", text: line.slice(3).trim() });
    else if (line.startsWith("- ")) {
      const last = out[out.length - 1];
      if (last?.type === "list") last.items.push(line.slice(2).trim());
      else out.push({ type: "list", items: [line.slice(2).trim()] });
    } else out.push({ type: "para", text: line.trim() });
  }
  return out;
}

/** Variáveis disponíveis no modelo (para a tela de edição). */
export const TEMPLATE_VARS: { key: string; label: string }[] = [
  { key: "NUMERO_CONTRATO", label: "Nº do contrato" },
  { key: "NOME_CLIENTE", label: "Nome do cliente" },
  { key: "CPF_CLIENTE", label: "CPF" },
  { key: "TELEFONE_CLIENTE", label: "Telefone" },
  { key: "EMAIL_CLIENTE", label: "E-mail" },
  { key: "ENDERECO_CLIENTE", label: "Endereço" },
  { key: "DATA_EVENTO", label: "Data do evento" },
  { key: "HORARIO_EVENTO", label: "Horário" },
  { key: "CAPACIDADE", label: "Capacidade" },
  { key: "PRECO_SEMANA", label: "Preço seg–sex" },
  { key: "PRECO_FIM_DE_SEMANA", label: "Preço fim de semana" },
  { key: "PRECO_GAS", label: "Preço do gás" },
  { key: "PRECO_FLIPERAMA", label: "Preço do fliperama" },
  { key: "GAS", label: "Gás (Sim/Não)" },
  { key: "FLIPERAMA", label: "Fliperama (Sim/Não)" },
  { key: "VALOR_LOCACAO", label: "Valor da locação" },
  { key: "VALOR_ADICIONAIS", label: "Adicionais" },
  { key: "VALOR_TOTAL", label: "Total" },
  { key: "PERCENTUAL_SINAL", label: "% do sinal" },
  { key: "VALOR_SINAL", label: "Valor do sinal" },
  { key: "VALOR_RESTANTE", label: "Restante" },
  { key: "PRAZO_RESTANTE", label: "Prazo do restante" },
  { key: "PIX_TIPO", label: "Tipo da chave (CPF, CNPJ…)" },
  { key: "PIX_CHAVE", label: "Chave Pix" },
  { key: "PIX_TITULAR", label: "Titular do Pix" },
  { key: "PIX_BANCO", label: "Banco" },
  { key: "DATA_ASSINATURA", label: "Data de hoje" },
];
