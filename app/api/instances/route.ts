import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { baseUrl, handle, requireUser } from "@/lib/api";
import { completeConnection, newSetupLink } from "@/lib/connect";

/**
 * Cria um número no painel.
 * mode = "setup": gera um link de conexão pelo Facebook (para você ou para o cliente abrir)
 * mode = "existing": usa um número que já está conectado no seu Kapso
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const { name, client_id, agent_id, mode, phone_number_id } = await req.json();
    if (!name?.trim()) return NextResponse.json({ error: "Dê um nome ao número." }, { status: 400 });
    const db = supabaseAdmin();
    const base = baseUrl(req);

    const { data: inst, error } = await db.from("instances").insert({
      owner_id: user.id, name: name.trim(), provider: "kapso",
      client_id: client_id || null, agent_id: agent_id || null, status: "conectando",
    }).select().single();
    if (error) throw error;

    try {
      if (mode === "existing") {
        const done = await completeConnection(inst.id, String(phone_number_id), base);
        return NextResponse.json({ instance: done });
      }
      const link = await newSetupLink(inst, base);
      return NextResponse.json({ instance: { ...inst, setup_link_url: link }, setup_link_url: link });
    } catch (e) {
      await db.from("instances").delete().eq("id", inst.id);
      throw e;
    }
  });
}

