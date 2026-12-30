import { supabaseAdmin } from "./supabase/clients";
import { getProvider, type IncomingMessage } from "./whatsapp";
import { generateReply, type Agent, type Turn } from "./ai";
import { phoneVariants } from "./phone";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OPT_OUT = /^\s*(pare|parar|para de|sair|stop|cancelar|remover|descadastr|n[aã]o (me )?(mande|envie|chame) mais|n[aã]o quero (mais )?receber)/i;
const typingFor = (t: string) => Math.min(6000, 1200 + t.length * 35);

type Admin = ReturnType<typeof supabaseAdmin>;

async function loadAgent(db: Admin, id?: string | null): Promise<(Agent & { client_id: string | null }) | null> {
  if (!id) return null;
  const { data } = await db.from("agents").select("*").eq("id", id).maybeSingle();
  return data && data.active ? data : null;
}

async function clientName(db: Admin, id?: string | null) {
  if (!id) return null;
  const { data } = await db.from("clients").select("name").eq("id", id).maybeSingle();
  return data?.name ?? null;
}

async function history(db: Admin, conversationId: string, limit = 30): Promise<Turn[]> {
  const { data } = await db
    .from("messages")
    .select("direction,content,created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).reverse().map((m: any) => ({ role: m.direction === "in" ? "user" : "assistant", content: m.content }));
}

type Inst = { id: string; owner_id: string; external_id: string | null; provider: string };

export function windowOpen(conv: { last_inbound_at?: string | null }) {
  return !!conv.last_inbound_at && Date.now() - new Date(conv.last_inbound_at).getTime() < 24 * 3600 * 1000 - 60_000;
}

async function record(db: Admin, inst: Inst, convId: string, text: string, sender: string, waId?: string) {
  await db.from("messages").insert({
    owner_id: inst.owner_id, conversation_id: convId, direction: "out", sender, content: text, wa_id: waId ?? null,
  });
  await db.from("conversations").update({ last_message: text, last_message_at: new Date().toISOString() }).eq("id", convId);
}

/** Envia texto livre (só dentro da janela de 24h) e grava a mensagem. */
export async function sendAndRecord(
  db: Admin,
  inst: Inst,
  conv: { id: string; phone: string; last_inbound_at?: string | null },
  text: string,
  sender: "ia" | "humano" | "campanha"
) {
  if (!inst.external_id) throw new Error("Número ainda não conectado.");
  if (!windowOpen(conv))
    throw new Error("Janela de 24h fechada: a pessoa não respondeu nas últimas 24 horas. Pela regra da Meta, só dá para enviar um modelo aprovado.");
  const r = await getProvider(inst.provider).sendText(inst.external_id, conv.phone, text);
  await record(db, inst, conv.id, text, sender, r.waId);
  return r;
}

export type TemplateChoice = { name: string; language: string; body: string; vars: Record<string, { source: string; value?: string }> };

/** Preenche as variáveis do modelo a partir do contato. */
export function resolveVars(tpl: TemplateChoice, ctx: { contactName: string; agentName: string; clientName?: string | null; notes?: string }) {
  const first = (ctx.contactName || "").trim().split(/\s+/)[0] || "tudo bem";
  const val = (k: string) => {
    const m = tpl.vars?.[k] ?? { source: "primeiro_nome" };
    switch (m.source) {
      case "nome": return ctx.contactName || first;
      case "agente": return ctx.agentName;
      case "empresa": return ctx.clientName || ctx.agentName;
      case "observacao": return ctx.notes || "-";
      case "texto": return m.value || "-";
      default: return first;
    }
  };
  const names = [...new Set([...tpl.body.matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]))];
  const params = names.map((n) => ({ name: /^\d+$/.test(n) ? undefined : n, value: val(n) }));
  const rendered = tpl.body.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_, n) => val(n));
  return { params, rendered };
}

/** Envia um modelo aprovado (abre conversa fora da janela de 24h) e grava. */
export async function sendTemplateAndRecord(db: Admin, inst: Inst, conv: { id: string; phone: string }, tpl: TemplateChoice, ctx: Parameters<typeof resolveVars>[1], sender: "campanha" | "humano") {
  if (!inst.external_id) throw new Error("Número ainda não conectado.");
  const { params, rendered } = resolveVars(tpl, ctx);
  const r = await getProvider(inst.provider).sendTemplate(inst.external_id, conv.phone, { name: tpl.name, language: tpl.language, bodyParams: params });
  await record(db, inst, conv.id, rendered, sender, r.waId);
  return r;
}

async function findContact(db: Admin, ownerId: string, phone: string) {
  const { data } = await db
    .from("contacts")
    .select("*")
    .eq("owner_id", ownerId)
    .in("phone", phoneVariants(phone))
    .order("last_contacted_at", { ascending: false, nullsFirst: false })
    .limit(1);
  return data?.[0] ?? null;
}

async function getOrCreateConversation(db: Admin, inst: any, phone: string, name: string, extra: Record<string, any> = {}) {
  const { data: found } = await db
    .from("conversations")
    .select("*")
    .eq("instance_id", inst.id)
    .in("phone", phoneVariants(phone))
    .limit(1);
  if (found?.[0]) return found[0];
  const { data, error } = await db
    .from("conversations")
    .upsert(
      { owner_id: inst.owner_id, instance_id: inst.id, phone, name, agent_id: inst.agent_id, ...extra },
      { onConflict: "instance_id,phone" }
    )
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Aplica o resultado detectado pela IA na conversa e no contato. */
async function applyOutcome(db: Admin, conv: any, contactId: string | null, outcome: string | null) {
  if (!outcome) return;
  if (outcome === "sem_interesse") {
    let days = 30;
    if (conv.campaign_id) {
      const { data: c } = await db.from("campaigns").select("recontact_days").eq("id", conv.campaign_id).maybeSingle();
      days = c?.recontact_days ?? 30;
    }
    await db.from("conversations").update({ ai_enabled: false, status: "encerrada", outcome: "sem_interesse" }).eq("id", conv.id);
    if (contactId)
      await db.from("contacts").update({ stage: "sem_interesse", recontact_at: new Date(Date.now() + days * 864e5).toISOString() }).eq("id", contactId);
  } else if (outcome === "humano") {
    await db.from("conversations").update({ ai_enabled: false, status: "precisa_humano" }).eq("id", conv.id);
  } else if (outcome === "interessado") {
    await db.from("conversations").update({ outcome: "interessado", status: "precisa_humano" }).eq("id", conv.id);
    if (contactId) await db.from("contacts").update({ stage: "interessado", recontact_at: null }).eq("id", contactId);
  }
}

/** Processa uma mensagem que chegou pelo webhook. */
export async function handleIncoming(msg: IncomingMessage) {
  const db = supabaseAdmin();
  const { data: inst } = await db.from("instances").select("*").eq("external_id", msg.instance).maybeSingle();
  if (!inst) return;

  if (msg.fromMe) {
    // mensagens que o painel enviou já estão gravadas; o que sobrar veio do celular (coexistência) ou do Kapso
    await sleep(msg.origin === "business_app" ? 0 : 4000);
    const { data: dup } = await db.from("messages").select("id").eq("wa_id", msg.waId).maybeSingle();
    if (dup || !msg.text) return;
    const conv = await getOrCreateConversation(db, inst, msg.phone, "");
    await db.from("messages").insert({ owner_id: inst.owner_id, conversation_id: conv.id, direction: "out", sender: "humano", content: msg.text, wa_id: msg.waId });
    // alguém respondeu por fora do painel: a IA sai dessa conversa para não atropelar
    await db.from("conversations").update({ last_message: msg.text, last_message_at: new Date().toISOString(), ai_enabled: false }).eq("id", conv.id);
    return;
  }
  if (!msg.text) return; // reações etc.

  const contact = await findContact(db, inst.owner_id, msg.phone);
  const conv = await getOrCreateConversation(db, inst, msg.phone, contact?.name || msg.pushName, { contact_id: contact?.id ?? null });

  const { error: insErr } = await db.from("messages").insert({
    owner_id: inst.owner_id, conversation_id: conv.id, direction: "in", sender: "contato", content: msg.text, wa_id: msg.waId,
  });
  if (insErr) return; // duplicada
  await db
    .from("conversations")
    .update({
      last_message: msg.text,
      last_message_at: new Date().toISOString(),
      last_inbound_at: new Date().toISOString(),
      unread: (conv.unread ?? 0) + 1,
      name: conv.name || contact?.name || msg.pushName || "",
      contact_id: conv.contact_id ?? contact?.id ?? null,
    })
    .eq("id", conv.id);

  if (contact && ["novo", "contatado", "sem_interesse"].includes(contact.stage)) {
    await db.from("contacts").update({ stage: "conversando", recontact_at: null }).eq("id", contact.id);
  }

  // pedido de descadastro: sai da lista para sempre
  if (OPT_OUT.test(msg.text)) {
    await db.from("conversations").update({ ai_enabled: false, status: "encerrada", outcome: "optout" }).eq("id", conv.id);
    if (contact) await db.from("contacts").update({ stage: "optout", opt_out: true, recontact_at: null }).eq("id", contact.id);
    await sendAndRecord(db, inst, { ...conv, last_inbound_at: new Date().toISOString() }, "Tudo bem, não vamos mais te enviar mensagens. Obrigado e desculpe o incômodo! 🙏", "ia").catch(() => {});
    return;
  }

  if (!inst.auto_reply || !conv.ai_enabled) return;
  const agent = await loadAgent(db, conv.agent_id || inst.agent_id);
  if (!agent) return;

  // espera a pessoa terminar de digitar (várias mensagens seguidas = uma resposta só)
  await sleep(6000);
  const { data: latest } = await db
    .from("messages").select("wa_id").eq("conversation_id", conv.id).eq("direction", "in")
    .order("created_at", { ascending: false }).limit(1);
  if (latest?.[0]?.wa_id !== msg.waId) return;
  const { data: fresh } = await db.from("conversations").select("*").eq("id", conv.id).single();
  if (!fresh?.ai_enabled) return;

  // marca como lida e mostra "digitando…" enquanto a IA pensa
  const provider = getProvider(inst.provider);
  await provider.typing(inst.external_id, msg.waId);

  const turns = await history(db, conv.id);
  const reply = await generateReply(agent, turns, await clientName(db, inst.client_id ?? agent.client_id), contact?.name || conv.name);
  for (const [i, part] of reply.parts.entries()) {
    if (i > 0) { await provider.typing(inst.external_id, msg.waId); await sleep(typingFor(part)); }
    await sendAndRecord(db, inst, fresh, part, "ia");
  }
  await applyOutcome(db, conv, contact?.id ?? conv.contact_id ?? null, reply.outcome);
}

// ---------------- Disparador de campanhas ----------------

function spNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false, weekday: "short",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24, weekday: get("weekday") };
}

const rand = (a: number, b: number) => Math.round(a + Math.random() * Math.max(0, b - a));
const later = (s: number) => new Date(Date.now() + s * 1000).toISOString();

export async function dispatchCampaigns(onlyCampaignId?: string) {
  const db = supabaseAdmin();
  const now = new Date().toISOString();
  let q = db.from("campaigns").select("*").eq("status", "ativa").lte("next_send_at", now);
  if (onlyCampaignId) q = q.eq("id", onlyCampaignId);
  const { data: camps } = await q;
  const log: any[] = [];

  for (const c of camps ?? []) {
    try {
      log.push({ campaign: c.name, ...(await runOne(db, c)) });
    } catch (e: any) {
      await db.from("campaigns").update({ last_error: String(e?.message ?? e).slice(0, 500), next_send_at: later(300) }).eq("id", c.id);
      log.push({ campaign: c.name, error: String(e?.message ?? e) });
    }
  }
  return log;
}

async function runOne(db: Admin, c: any) {
  const sp = spNow();
  // horário comercial, segunda a sábado
  if (sp.weekday === "Sun" || sp.hour < c.hour_start || sp.hour >= c.hour_end) {
    await db.from("campaigns").update({ next_send_at: later(900) }).eq("id", c.id);
    return { skipped: "fora do horário" };
  }
  let sentToday = c.sent_day === sp.day ? c.sent_today : 0;
  if (sentToday >= c.daily_limit) {
    await db.from("campaigns").update({ next_send_at: later(1800), sent_day: sp.day, sent_today: sentToday }).eq("id", c.id);
    return { skipped: "limite diário atingido" };
  }

  // trava: só um processo pega esta campanha nesta rodada
  const { data: claimed } = await db
    .from("campaigns")
    .update({ next_send_at: later(rand(c.min_delay_s, c.max_delay_s)) })
    .eq("id", c.id).eq("next_send_at", c.next_send_at)
    .select("id");
  if (!claimed?.length) return { skipped: "já em processamento" };

  const { data: inst } = await db.from("instances").select("*").eq("id", c.instance_id).single();
  if (inst.status !== "conectado") {
    await db.from("campaigns").update({ last_error: "Número desconectado", next_send_at: later(600) }).eq("id", c.id);
    return { skipped: "número desconectado" };
  }
  const agent = await loadAgent(db, c.agent_id || inst.agent_id);
  if (!agent) {
    await db.from("campaigns").update({ status: "pausada", last_error: "Campanha sem agente ativo" }).eq("id", c.id);
    return { skipped: "sem agente" };
  }

  const nowIso = new Date().toISOString();
  const { data: next } = await db
    .from("contacts")
    .select("*")
    .eq("list_id", c.list_id)
    .eq("opt_out", false)
    .or(`stage.eq.novo,and(stage.in.(contatado,sem_interesse),recontact_at.lte.${nowIso},attempts.lt.${c.max_attempts})`)
    .order("attempts", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1);
  const contact = next?.[0];

  if (!contact) {
    const { count } = await db
      .from("contacts").select("id", { count: "exact", head: true })
      .eq("list_id", c.list_id).eq("opt_out", false)
      .in("stage", ["contatado", "sem_interesse"]).lt("attempts", c.max_attempts).not("recontact_at", "is", null);
    if (count) {
      const { data: soon } = await db
        .from("contacts").select("recontact_at").eq("list_id", c.list_id).eq("opt_out", false)
        .in("stage", ["contatado", "sem_interesse"]).lt("attempts", c.max_attempts)
        .order("recontact_at", { ascending: true }).limit(1);
      await db.from("campaigns").update({ next_send_at: soon?.[0]?.recontact_at ?? later(86400), last_error: null }).eq("id", c.id);
      return { waiting: `${count} contato(s) aguardando o prazo de retomada` };
    }
    await db.from("campaigns").update({ status: "concluida" }).eq("id", c.id);
    return { done: true };
  }

  const attempt = (contact.attempts ?? 0) + 1;
  // pela regra da Meta, a abertura (e a retomada) é sempre um modelo aprovado
  const useRecontact = attempt > 1 && c.recontact_template_name;
  const tpl: TemplateChoice | null = useRecontact
    ? { name: c.recontact_template_name, language: c.recontact_template_language, body: c.recontact_template_body ?? "", vars: c.recontact_template_vars ?? {} }
    : c.template_name
      ? { name: c.template_name, language: c.template_language, body: c.template_body ?? "", vars: c.template_vars ?? {} }
      : null;
  if (!tpl) {
    await db.from("campaigns").update({ status: "pausada", last_error: "Escolha um modelo aprovado para a campanha." }).eq("id", c.id);
    return { skipped: "sem modelo" };
  }
  const conv = await getOrCreateConversation(db, inst, contact.phone, contact.name, {
    contact_id: contact.id, campaign_id: c.id, agent_id: agent.id,
  });

  try {
    await sendTemplateAndRecord(db, inst, conv, tpl, {
      contactName: contact.name, agentName: agent.name, notes: contact.notes,
      clientName: await clientName(db, inst.client_id ?? agent.client_id),
    }, "campanha");
  } catch (e: any) {
    await db.from("campaign_sends").insert({ owner_id: c.owner_id, campaign_id: c.id, contact_id: contact.id, status: "erro", error: String(e?.message ?? e).slice(0, 300), attempt });
    await db.from("contacts").update({ attempts: attempt, last_contacted_at: nowIso, stage: "contatado", recontact_at: later(c.recontact_days * 86400) }).eq("id", contact.id);
    throw e;
  }

  await db.from("conversations").update({
    contact_id: contact.id, campaign_id: c.id, agent_id: agent.id, ai_enabled: true, status: "aberta", outcome: null,
  }).eq("id", conv.id);
  await db.from("contacts").update({
    stage: "contatado", attempts: attempt, last_contacted_at: nowIso, recontact_at: later(c.recontact_days * 86400),
  }).eq("id", contact.id);
  await db.from("campaign_sends").insert({ owner_id: c.owner_id, campaign_id: c.id, contact_id: contact.id, status: "enviado", attempt });
  await db.from("campaigns").update({ sent_day: sp.day, sent_today: sentToday + 1, last_error: null }).eq("id", c.id);
  return { sent: contact.phone, attempt };
}
