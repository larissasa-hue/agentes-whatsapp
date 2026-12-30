/** Normaliza telefone brasileiro para o formato 55DDDNUMERO (só dígitos). */
export function normalizePhone(raw: string): string {
  let d = (raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = "55" + d; // DDD + número sem país
  return d;
}

/** Variações com e sem o nono dígito, para casar números do WhatsApp com a lista. */
export function phoneVariants(phone: string): string[] {
  const d = normalizePhone(phone);
  const out = new Set([d]);
  if (d.startsWith("55")) {
    if (d.length === 13 && d[4] === "9") out.add(d.slice(0, 4) + d.slice(5));
    if (d.length === 12) out.add(d.slice(0, 4) + "9" + d.slice(4));
  }
  return [...out];
}

export function jidToPhone(jid?: string | null): string {
  if (!jid) return "";
  return jid.split("@")[0].split(":")[0].replace(/\D/g, "");
}

export function formatPhone(p: string): string {
  const d = (p || "").replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4);
    const n = d.slice(4);
    return `(${ddd}) ${n.slice(0, n.length - 4)}-${n.slice(-4)}`;
  }
  return d ? "+" + d : "";
}
