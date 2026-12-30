import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { handle, requireUser } from "@/lib/api";
import { sendAndRecord, sendTemplateAndRecord } from "@/lib/engine";

/** Mensagem manual enviada pelo painel (texto livre dentro de 24h, ou modelo aprovado). */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const { conversation_id, text, template, pause_ai } = await req.json();
    const db = supabaseAdmin();
    const { data: conv } = await db.from("conversations").select("*").eq("id", conversation_id).eq("owner_id", user.id).maybeSingle();
    if (!conv) return NextResponse.json({ error: "Conversa não encontrada" }, { status: 404 });
    const { data: inst } = await db.from("instances").select("*").eq("id", conv.instance_id).single();

    if (template) {
      const { data: agent } = conv.agent_id ? await db.from("agents").select("name").eq("id", conv.agent_id).maybeSingle() : { data: null };
      await sendTemplateAndRecord(db, inst, conv, template, { contactName: conv.name, agentName: agent?.name ?? "" }, "humano");
      return NextResponse.json({ ok: true });
    }
    if (!text?.trim()) return NextResponse.json({ error: "Mensagem vazia" }, { status: 400 });
    await sendAndRecord(db, inst, conv, text.trim(), "humano");
    if (pause_ai !== false) await db.from("conversations").update({ ai_enabled: false }).eq("id", conv.id);
    return NextResponse.json({ ok: true });
  });
}
