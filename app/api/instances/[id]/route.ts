import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { baseUrl, handle, requireUser } from "@/lib/api";
import { listNumbers, ensureWebhook } from "@/lib/kapso-platform";
import { completeConnection, newSetupLink, refreshStatus, webhookUrl } from "@/lib/connect";

async function load(id: string, userId: string) {
  const db = supabaseAdmin();
  const { data } = await db.from("instances").select("*").eq("id", id).eq("owner_id", userId).maybeSingle();
  if (!data) throw NextResponse.json({ error: "Número não encontrado" }, { status: 404 });
  return { db, inst: data };
}

/** Atualiza o estado do número no Kapso. Se ainda está aguardando conexão, procura o número do cliente. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const { inst } = await load(id, user.id);
    if (!inst.external_id && inst.kapso_customer_id) {
      const nums = await listNumbers({ customer_id: inst.kapso_customer_id }).catch(() => []);
      const db = supabaseAdmin();
      const { data: used } = await db.from("instances").select("external_id").not("external_id", "is", null);
      const free = nums.find((n) => !(used ?? []).some((u: any) => u.external_id === n.phone_number_id));
      if (free) return NextResponse.json({ instance: await completeConnection(inst.id, free.phone_number_id, baseUrl(req), free) });
      return NextResponse.json({ instance: inst });
    }
    return NextResponse.json({ instance: await refreshStatus(inst) });
  });
}

/** action: new-link | resync-webhook */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const { action } = await req.json();
    const { inst } = await load(id, user.id);
    if (action === "new-link") return NextResponse.json({ setup_link_url: await newSetupLink(inst, baseUrl(req)) });
    if (action === "resync-webhook" && inst.external_id) {
      await ensureWebhook(inst.external_id, webhookUrl(baseUrl(req)));
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  });
}

/** Remove o número do painel (no Kapso ele continua conectado). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const { db, inst } = await load(id, user.id);
    await db.from("instances").delete().eq("id", inst.id);
    return NextResponse.json({ ok: true });
  });
}
