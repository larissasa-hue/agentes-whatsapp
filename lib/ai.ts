import Anthropic from "@anthropic-ai/sdk";

export type Agent = {
  id: string; name: string; segment: string; persona: string; knowledge: string;
  goal: string; opening_template: string;
};
export type Turn = { role: "user" | "assistant"; content: string };
export type Outcome = "interessado" | "sem_interesse" | "humano" | null;

const MODEL = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

function client() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Configure ANTHROPIC_API_KEY nas variáveis da Vercel.");
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}

export function systemPrompt(agent: Agent, clientName?: string | null, contactName?: string | null) {
  return `Você é ${agent.name}, consultor(a) de ${agent.segment || "vendas"}${clientName ? ` da empresa ${clientName}` : ""}, conversando pelo WhatsApp.
${contactName ? `O nome do contato é ${contactName}.` : ""}

## Persona e tom
${agent.persona || "Simpático(a), direto(a) e consultivo(a). Fala como uma pessoa real, sem jargão de vendedor."}

## Objetivo da conversa
${agent.goal || "Entender a necessidade do contato e despertar interesse para uma conversa com um especialista."}

## Base de conhecimento (a única fonte de fatos que você pode usar)
${agent.knowledge || "(sem conteúdo cadastrado)"}

## Regras
- Escreva em português do Brasil, como no WhatsApp: mensagens curtas (1 a 3 frases), no máximo uma pergunta por vez, sem markdown, sem listas longas e com poucos emojis.
- Nunca invente preços, taxas, prazos, parcelas ou condições que não estejam na base de conhecimento. Se não souber, diga que vai confirmar com um especialista e termine com a tag #HUMANO.
- Não afirme ser humano. Se perguntarem se é robô ou IA, diga com honestidade que é o assistente virtual${clientName ? ` da ${clientName}` : ""} e que um especialista pode assumir quando a pessoa quiser.
- Se a pessoa disser que não tem interesse, que agora não é o momento, ou pedir para parar: agradeça em uma frase educada, NÃO insista, e termine com a tag #SEM_INTERESSE.
- Se a pessoa demonstrar interesse real (pedir simulação, proposta, valores, ou aceitar conversar com especialista), continue ajudando e termine com a tag #INTERESSADO.
- Se a pessoa pedir para falar com um humano, reclamar, ou o assunto fugir do seu conhecimento, diga que vai chamar alguém da equipe e termine com a tag #HUMANO.
- Se quiser mandar mais de um balão, separe com uma linha em branco (no máximo 3 balões).
- As tags (#INTERESSADO, #SEM_INTERESSE, #HUMANO) ficam sozinhas na última linha e nunca são mostradas ao contato.`;
}

/** Junta turnos seguidos do mesmo papel e garante que a conversa começa com "user". */
function normalize(turns: Turn[]): Turn[] {
  const out: Turn[] = [];
  for (const t of turns) {
    if (!t.content?.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.content += "\n" + t.content;
    else out.push({ ...t });
  }
  if (out[0]?.role === "assistant") out.unshift({ role: "user", content: "[Você iniciou esta conversa enviando a primeira mensagem.]" });
  if (out[out.length - 1]?.role === "assistant") out.push({ role: "user", content: "[O contato ainda não respondeu. Continue de forma natural.]" });
  return out;
}

export function parseReply(raw: string): { text: string; outcome: Outcome; parts: string[] } {
  let outcome: Outcome = null;
  if (/#SEM_INTERESSE/i.test(raw)) outcome = "sem_interesse";
  else if (/#HUMANO/i.test(raw)) outcome = "humano";
  else if (/#INTERESSADO/i.test(raw)) outcome = "interessado";
  const text = raw.replace(/#(SEM_INTERESSE|HUMANO|INTERESSADO)/gi, "").trim();
  const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).slice(0, 3);
  return { text, outcome, parts: parts.length ? parts : [text] };
}

export async function generateReply(agent: Agent, history: Turn[], clientName?: string | null, contactName?: string | null) {
  const res = await client().messages.create({
    model: MODEL(),
    max_tokens: 600,
    system: systemPrompt(agent, clientName, contactName),
    messages: normalize(history),
  });
  const raw = res.content.map((b: any) => (b.type === "text" ? b.text : "")).join("").trim();
  return parseReply(raw);
}

export function fillTemplate(tpl: string, name: string) {
  const first = (name || "").trim().split(/\s+/)[0] || "";
  return tpl
    .replace(/\{primeiro_nome\}/gi, first)
    .replace(/\{nome\}/gi, name || first)
    .replace(/\s+,/g, ",")
    .trim();
}

/** Primeira mensagem (ou retomada, se attempt > 1). */
export async function generateOpening(
  agent: Agent,
  opts: { contactName: string; clientName?: string | null; attempt: number; notes?: string; previous?: Turn[] }
) {
  if (opts.attempt <= 1 && agent.opening_template?.trim()) {
    return [fillTemplate(agent.opening_template, opts.contactName)];
  }
  const instr =
    opts.attempt <= 1
      ? `Escreva a PRIMEIRA mensagem de abordagem para ${opts.contactName || "o contato"}. Seja curto(a), humano(a), sem cara de propaganda, apresente-se em uma frase e termine com uma pergunta simples que convide a responder. Não use tags.`
      : `Vocês já tiveram contato há cerca de um mês e a pessoa não seguiu a conversa ou disse que não era o momento. Escreva UMA mensagem de retomada, bem diferente da anterior, leve e sem pressão, trazendo um motivo novo para conversar. Não use tags.`;
  const extra = opts.notes ? `\nObservações sobre o contato: ${opts.notes}` : "";
  const prev = opts.previous?.length
    ? `\n\nHistórico anterior:\n${opts.previous.map((t) => `${t.role === "user" ? "Contato" : "Você"}: ${t.content}`).join("\n")}`
    : "";
  const res = await client().messages.create({
    model: MODEL(),
    max_tokens: 400,
    system: systemPrompt(agent, opts.clientName, opts.contactName),
    messages: [{ role: "user", content: instr + extra + prev }],
  });
  const raw = res.content.map((b: any) => (b.type === "text" ? b.text : "")).join("").trim();
  return parseReply(raw).parts;
}
