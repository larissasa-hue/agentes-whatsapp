import { NextResponse } from "next/server";
import { dispatchCampaigns } from "@/lib/engine";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

async function run(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token") ?? req.headers.get("authorization")?.replace("Bearer ", "");
  if (!process.env.CRON_SECRET || token !== process.env.CRON_SECRET)
    return NextResponse.json({ error: "token inválido" }, { status: 401 });
  const log = await dispatchCampaigns();
  return NextResponse.json({ ok: true, log });
}
export const GET = run;
export const POST = run;
