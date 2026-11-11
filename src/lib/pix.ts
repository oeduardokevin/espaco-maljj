/**
 * Pix "copia e cola" (BR Code, padrão EMV do Banco Central) com valor.
 * Funciona em qualquer app de banco: lê pelo QR ou colando o texto.
 */
function field(id: string, value: string) {
  return id + String(value.length).padStart(2, "0") + value;
}

function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const clean = (s: string, max: number) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").toUpperCase().slice(0, max).trim();

export function pixPayload({ key, name, city, amount, txid }: { key: string; name: string; city: string; amount?: number | null; txid?: string }) {
  const account = field("00", "br.gov.bcb.pix") + field("01", key.trim());
  let p =
    field("00", "01") +
    field("01", "11") + // QR estático (reutilizável): alguns bancos exigem este campo
    field("26", account) +
    field("52", "0000") +
    field("53", "986") +
    (amount && amount > 0 ? field("54", amount.toFixed(2)) : "") +
    field("58", "BR") +
    field("59", clean(name, 25)) +
    field("60", clean(city, 15)) +
    field("62", field("05", (txid ? clean(txid, 25).replace(/ /g, "") : "") || "***"));
  p += "6304";
  return p + crc16(p);
}
