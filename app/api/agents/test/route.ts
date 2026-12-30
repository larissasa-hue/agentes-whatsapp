import { NextResponse } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { generateOpening, generateReply } from "@/lib/ai";

/** Simulador: conversa com o agente sem enviar nada no WhatsApp. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser();
    const { agent, messages, opening, contactName } = await req.json();
    if (opening) {
      const parts = await generateOpening(agent, { contactName: contactName || "Maria", attempt: 1 });
      return NextResponse.json({ parts, outcome: null });
    }
    const r = await generateReply(agent, messages ?? [], null, contactName || "Maria");
    return NextResponse.json({ parts: r.parts, outcome: r.outcome });
  });
}
