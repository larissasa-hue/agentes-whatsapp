/** Gestão no Kapso: clientes, links de conexão, números, webhooks e modelos. */
import { kapsoFetch, META_BASE, PLATFORM_BASE } from "./whatsapp/kapso";

export async function createCustomer(name: string, externalId: string) {
  const d = await kapsoFetch(`${PLATFORM_BASE}/customers`, {
    method: "POST",
    body: JSON.stringify({ customer: { name, external_customer_id: externalId } }),
  });
  return d?.data?.id as string;
}

export async function createSetupLink(customerId: string, successUrl: string, failureUrl: string) {
  const d = await kapsoFetch(`${PLATFORM_BASE}/customers/${customerId}/setup_links`, {
    method: "POST",
    body: JSON.stringify({
      setup_link: {
        success_redirect_url: successUrl,
        failure_redirect_url: failureUrl,
        allowed_connection_types: ["coexistence", "dedicated"],
        language: "pt",
        theme_config: { primary_color: "#059669" },
      },
    }),
  });
  return { url: d?.data?.url as string, id: d?.data?.id as string };
}

export type KapsoNumber = {
  phone_number_id: string; display_phone_number: string; name?: string; status?: string;
  customer_id?: string | null; quality_rating?: string; business_account_id?: string; verified_name?: string;
};

export async function listNumbers(filter: { customer_id?: string; phone_number_id?: string } = {}): Promise<KapsoNumber[]> {
  const q = new URLSearchParams({ per_page: "100" });
  if (filter.customer_id) q.set("customer_id", filter.customer_id);
  if (filter.phone_number_id) q.set("phone_number_id", filter.phone_number_id);
  const d = await kapsoFetch(`${PLATFORM_BASE}/whatsapp/phone_numbers?${q}`);
  return (d?.data ?? []).map((n: any) => ({ ...n, phone_number_id: String(n.phone_number_id ?? n.id) }));
}

export async function getNumber(phoneNumberId: string) {
  return (await listNumbers({ phone_number_id: phoneNumberId }))[0] ?? null;
}

/** Cadastra (uma vez) o webhook do painel no número. */
export async function ensureWebhook(phoneNumberId: string, url: string) {
  const base = `${PLATFORM_BASE}/whatsapp/phone_numbers/${phoneNumberId}/webhooks`;
  try {
    const list = await kapsoFetch(base);
    const clean = (u: string) => u.split("?")[0];
    if ((list?.data ?? []).some((w: any) => clean(w.url) === clean(url) && w.active !== false)) return;
  } catch { /* listar pode não existir: segue e cria */ }
  await kapsoFetch(base, {
    method: "POST",
    body: JSON.stringify({
      whatsapp_webhook: {
        url, kind: "kapso", payload_version: "v2", active: true,
        secret_key: process.env.WEBHOOK_SECRET,
        events: ["whatsapp.message.received", "whatsapp.message.sent"],
        buffer_enabled: false,
      },
    }),
  });
}

export type Template = {
  id: string; name: string; language: string; status: string; category: string;
  body: string; header?: string; headerFormat?: string; vars: string[]; headerVars: string[]; example?: string[];
};

const varsOf = (t?: string) => [...new Set([...(t ?? "").matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]))];

export async function listTemplates(businessAccountId: string): Promise<Template[]> {
  const d = await kapsoFetch(`${META_BASE}/${businessAccountId}/message_templates?limit=100`);
  return (d?.data ?? []).map((t: any) => {
    const body = t.components?.find((c: any) => c.type === "BODY");
    const header = t.components?.find((c: any) => c.type === "HEADER");
    return {
      id: t.id, name: t.name, language: t.language, status: t.status, category: t.category,
      body: body?.text ?? "", header: header?.text, headerFormat: header?.format,
      vars: varsOf(body?.text), headerVars: header?.format === "TEXT" ? varsOf(header?.text) : [],
      example: body?.example?.body_text?.[0],
    };
  });
}

/** Envia um modelo novo para aprovação da Meta. */
export async function createTemplate(businessAccountId: string, t: { name: string; category: string; language: string; body: string; examples: string[]; footer?: string }) {
  const vars = varsOf(t.body);
  const named = vars.some((v) => !/^\d+$/.test(v));
  const bodyComp: any = { type: "BODY", text: t.body };
  if (vars.length) {
    bodyComp.example = named
      ? { body_text_named_params: vars.map((v, i) => ({ param_name: v, example: t.examples[i] || "Maria" })) }
      : { body_text: [vars.map((_, i) => t.examples[i] || "Maria")] };
  }
  const components: any[] = [bodyComp];
  if (t.footer?.trim()) components.push({ type: "FOOTER", text: t.footer.trim() });
  return kapsoFetch(`${META_BASE}/${businessAccountId}/message_templates`, {
    method: "POST",
    body: JSON.stringify({
      name: t.name, category: t.category, language: t.language,
      ...(named ? { parameter_format: "NAMED" } : {}),
      components,
    }),
  });
}
