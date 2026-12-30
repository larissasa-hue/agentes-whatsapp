import { createHmac } from "crypto";
import { supabaseAdmin } from "./supabase/clients";
import { createCustomer, createSetupLink, ensureWebhook, getNumber, type KapsoNumber } from "./kapso-platform";

export function webhookUrl(base: string) {
  return `${base.replace(/\/$/, "")}/api/webhook/kapso?token=${process.env.WEBHOOK_SECRET ?? ""}`;
}

/** Assinatura do link de retorno (impede que alguém "conecte" um número em outra instância). */
export function callbackSig(instanceId: string) {
  return createHmac("sha256", process.env.WEBHOOK_SECRET ?? "x").update(instanceId).digest("hex").slice(0, 32);
}

const mapStatus = (s?: string) => (s && /CONNECTED|ACTIVE/i.test(s) ? "conectado" : s ? "desconectado" : "conectado");

/** Liga uma instância do painel a um phone_number_id do Kapso e cadastra o webhook. */
export async function completeConnection(instanceId: string, phoneNumberId: string, base: string, known?: KapsoNumber | null) {
  const db = supabaseAdmin();
  const { data: inst } = await db.from("instances").select("*").eq("id", instanceId).single();
  const num = known ?? (await getNumber(phoneNumberId));
  if (!num) throw new Error("Esse número não foi encontrado no seu projeto Kapso.");
  if (inst.kapso_customer_id && num.customer_id && num.customer_id !== inst.kapso_customer_id)
    throw new Error("Esse número pertence a outro cliente no Kapso.");

  const { data: other } = await db.from("instances").select("id,name").eq("external_id", num.phone_number_id).neq("id", instanceId).maybeSingle();
  if (other) throw new Error(`Esse número já está no painel como "${other.name}".`);

  await ensureWebhook(num.phone_number_id, webhookUrl(base));
  const { data, error } = await db.from("instances").update({
    external_id: num.phone_number_id,
    phone: (num.display_phone_number ?? "").replace(/\D/g, "") || null,
    business_account_id: num.business_account_id ?? null,
    quality_rating: num.quality_rating ?? null,
    status: mapStatus(num.status),
    setup_link_url: null,
  }).eq("id", instanceId).select().single();
  if (error) throw error;
  return data;
}

export async function refreshStatus(inst: any) {
  if (!inst.external_id) return inst;
  const num = await getNumber(inst.external_id).catch(() => null);
  if (!num) return inst;
  const patch = {
    status: mapStatus(num.status), quality_rating: num.quality_rating ?? null,
    business_account_id: inst.business_account_id ?? num.business_account_id ?? null,
    phone: inst.phone || (num.display_phone_number ?? "").replace(/\D/g, "") || null,
  };
  await supabaseAdmin().from("instances").update(patch).eq("id", inst.id);
  return { ...inst, ...patch };
}

/** Cria (ou reaproveita) o cliente no Kapso e gera o link de conexão. */
export async function newSetupLink(inst: any, base: string) {
  const db = supabaseAdmin();
  let customerId: string | null = inst.kapso_customer_id;
  let client: any = null;
  if (inst.client_id) {
    ({ data: client } = await db.from("clients").select("*").eq("id", inst.client_id).single());
    customerId = customerId || client?.kapso_customer_id || null;
  }
  if (!customerId) {
    customerId = await createCustomer(client?.name || inst.name, client ? `client_${client.id}` : `instance_${inst.id}`);
    if (client) await db.from("clients").update({ kapso_customer_id: customerId }).eq("id", client.id);
  }
  const cb = `${base}/api/kapso/callback?instance=${inst.id}&sig=${callbackSig(inst.id)}`;
  const link = await createSetupLink(customerId, cb, `${cb}&falhou=1`);
  await db.from("instances").update({ kapso_customer_id: customerId, setup_link_url: link.url }).eq("id", inst.id);
  return link.url;
}
