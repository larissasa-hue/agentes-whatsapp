import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { handle, requireUser } from "@/lib/api";
import { dispatchCampaigns } from "@/lib/engine";

export const maxDuration = 120;

/** "Enviar próximo agora": dispara um contato da campanha sem esperar o intervalo. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const db = supabaseAdmin();
    const { data: c } = await db.from("campaigns").select("id,status").eq("id", id).eq("owner_id", user.id).maybeSingle();
    if (!c) return NextResponse.json({ error: "Campanha não encontrada" }, { status: 404 });
    if (c.status !== "ativa") return NextResponse.json({ error: "Inicie a campanha primeiro." }, { status: 400 });
    await db.from("campaigns").update({ next_send_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id);
    const log = await dispatchCampaigns(id);
    return NextResponse.json({ ok: true, log });
  });
}
