import { NextResponse, after } from "next/server";
import { getProvider } from "@/lib/whatsapp";
import { handleIncoming } from "@/lib/engine";

export const maxDuration = 120;

export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider: pid } = await ctx.params;
  const provider = getProvider(pid);
  const raw = await req.text();
  const token = new URL(req.url).searchParams.get("token");
  const tokenOk = !!process.env.WEBHOOK_SECRET && token === process.env.WEBHOOK_SECRET;
  if (!tokenOk && !provider.verifyWebhook(raw, req.headers))
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });

  let body: any = null;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }
  const events = provider.parseWebhook(body, req.headers);

  // responde rápido (o Kapso espera 200) e processa em segundo plano
  after(async () => {
    for (const ev of events) {
      try {
        if (ev.type === "message" && ev.message) await handleIncoming(ev.message);
      } catch (e) {
        console.error("webhook", e);
      }
    }
  });
  return NextResponse.json({ ok: true });
}
