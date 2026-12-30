import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { handle, requireUser } from "@/lib/api";
import { createTemplate, listTemplates } from "@/lib/kapso-platform";
import { refreshStatus } from "@/lib/connect";

async function waba(id: string, userId: string) {
  const db = supabaseAdmin();
  const { data } = await db.from("instances").select("*").eq("id", id).eq("owner_id", userId).maybeSingle();
  if (!data) throw NextResponse.json({ error: "Número não encontrado" }, { status: 404 });
  const inst = data.business_account_id ? data : await refreshStatus(data);
  if (!inst.business_account_id) throw NextResponse.json({ error: "Conecte o número antes de usar modelos." }, { status: 400 });
  return inst.business_account_id as string;
}

/** Lista os modelos (templates) da conta WhatsApp desse número. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    return NextResponse.json({ templates: await listTemplates(await waba(id, user.id)) });
  });
}

/** Envia um modelo novo para aprovação da Meta. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const t = await req.json();
    const name = String(t.name ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!name || !t.body?.trim()) return NextResponse.json({ error: "Informe nome e texto do modelo." }, { status: 400 });
    const r = await createTemplate(await waba(id, user.id), {
      name, category: t.category === "UTILITY" ? "UTILITY" : "MARKETING", language: t.language || "pt_BR",
      body: t.body.trim(), examples: t.examples ?? [], footer: t.footer,
    });
    return NextResponse.json({ ok: true, result: r });
  });
}
