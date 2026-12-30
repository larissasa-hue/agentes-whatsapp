import { createHmac, timingSafeEqual } from "crypto";
import type { ParsedEvent, TemplateParam, WhatsAppProvider } from "./index";
import { jidToPhone } from "../phone";

export const META_BASE = "https://api.kapso.ai/meta/whatsapp/v24.0";
export const PLATFORM_BASE = "https://api.kapso.ai/platform/v1";

export function kapsoKey() {
  const k = process.env.KAPSO_API_KEY;
  if (!k) throw new Error("Configure KAPSO_API_KEY nas variáveis da Vercel.");
  return k;
}

/** Chamada genérica à API do Kapso. */
export async function kapsoFetch(url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", "X-API-Key": kapsoKey(), ...(init.headers || {}) },
    cache: "no-store",
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const e = data?.error;
    const msg = typeof e === "string" ? e : e?.error_user_msg || e?.message || (typeof data === "string" ? data : JSON.stringify(data));
    const code = typeof e === "object" ? e?.code : undefined;
    const err: any = new Error(friendly(code, `Kapso ${res.status}: ${msg}`.slice(0, 400)));
    err.code = code;
    throw err;
  }
  return data;
}

/** Traduz os erros mais comuns da Meta para português. */
function friendly(code: number | undefined, fallback: string) {
  switch (code) {
    case 131047: return "Janela de 24h fechada: essa pessoa não respondeu nas últimas 24 horas. Envie um modelo aprovado.";
    case 131026: return "Mensagem não entregue: o número pode não ter WhatsApp ou bloqueou o recebimento.";
    case 131049: return "A Meta não entregou para manter a qualidade do ecossistema (limite de marketing para esse contato). Tente depois.";
    case 131056: return "Muitas mensagens para o mesmo contato em pouco tempo. Aguarde um pouco.";
    case 130472: return "Contato faz parte de um experimento da Meta e não recebeu modelo de marketing.";
    case 132001: return "Modelo não encontrado ou não aprovado nesse idioma.";
    case 132000: return "Quantidade de variáveis do modelo não confere.";
    default: return fallback;
  }
}

const params = (list: TemplateParam[]) =>
  list.map((p) => (p.name ? { type: "text", parameter_name: p.name, text: p.value } : { type: "text", text: p.value }));

function pickPhone(d: any, fallback: string) {
  return jidToPhone(d?.contacts?.[0]?.wa_id) || fallback;
}

export const kapso: WhatsAppProvider = {
  id: "kapso",

  async sendText(phoneNumberId, to, text) {
    const d = await kapsoFetch(`${META_BASE}/${phoneNumberId}/messages`, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: text, preview_url: false } }),
    });
    return { waId: d?.messages?.[0]?.id, phone: pickPhone(d, to) };
  },

  async sendTemplate(phoneNumberId, to, tpl) {
    const components: any[] = [];
    if (tpl.headerParams?.length) components.push({ type: "header", parameters: params(tpl.headerParams) });
    if (tpl.bodyParams.length) components.push({ type: "body", parameters: params(tpl.bodyParams) });
    const d = await kapsoFetch(`${META_BASE}/${phoneNumberId}/messages`, {
      method: "POST",
      body: JSON.stringify({
        messaging_product: "whatsapp", recipient_type: "individual", to, type: "template",
        template: { name: tpl.name, language: { code: tpl.language }, ...(components.length ? { components } : {}) },
      }),
    });
    return { waId: d?.messages?.[0]?.id, phone: pickPhone(d, to) };
  },

  async typing(phoneNumberId, inboundWaId) {
    await kapsoFetch(`${META_BASE}/${phoneNumberId}/messages`, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: inboundWaId, typing_indicator: { type: "text" } }),
    }).catch(() => {});
  },

  verifyWebhook(rawBody, headers) {
    const secret = process.env.WEBHOOK_SECRET;
    const sig = headers.get("x-webhook-signature");
    if (!secret || !sig) return false;
    const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    const a = Buffer.from(expected), b = Buffer.from(sig.replace(/^sha256=/, ""));
    return a.length === b.length && timingSafeEqual(a, b);
  },

  parseWebhook(body, headers) {
    const event = headers.get("x-webhook-event") || body?.type || "";
    const items: any[] = body?.batch && Array.isArray(body?.data) ? body.data : [body];
    const out: ParsedEvent[] = [];
    for (const it of items) {
      const m = it?.message;
      const instance = String(it?.phone_number_id ?? it?.conversation?.phone_number_id ?? "");
      if (!m?.id || !instance) continue;
      const fromMe = event === "whatsapp.message.sent" || m?.kapso?.direction === "outbound";
      if (!fromMe && event && event !== "whatsapp.message.received") continue;
      if (m?.kapso?.origin === "history_sync") continue;
      const phone = jidToPhone(fromMe ? m.to : m.from) || jidToPhone(it?.conversation?.phone_number);
      if (!phone) continue;
      out.push({
        type: "message",
        instance,
        message: {
          instance, waId: m.id, phone, fromMe, origin: m?.kapso?.origin,
          pushName: it?.conversation?.contact_name ?? "",
          text: extractText(m),
        },
      });
    }
    return out.length ? out : [{ type: "ignore", instance: "" }];
  },
};

function extractText(m: any): string {
  const t = m?.type;
  if (m?.kapso?.content) return String(m.kapso.content);
  if (t === "text") return m.text?.body ?? "";
  if (t === "button") return m.button?.text ?? "";
  if (t === "interactive") return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "[resposta interativa]";
  if (t === "image") return m.image?.caption ? `[imagem] ${m.image.caption}` : "[imagem]";
  if (t === "video") return m.video?.caption ? `[vídeo] ${m.video.caption}` : "[vídeo]";
  if (t === "audio") return "[áudio]";
  if (t === "document") return `[documento] ${m.document?.filename ?? ""}`.trim();
  if (t === "sticker") return "[figurinha]";
  if (t === "location") return "[localização]";
  if (t === "contacts") return "[contato]";
  if (t === "reaction") return "";
  if (t === "template") return m.template?.name ? `[modelo: ${m.template.name}]` : "[modelo]";
  return m?.text?.body ?? "";
}
