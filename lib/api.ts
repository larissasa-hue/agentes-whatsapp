import { NextResponse } from "next/server";
import { currentUser } from "./supabase/clients";

export async function requireUser() {
  const user = await currentUser();
  if (!user) throw NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  return user;
}

export function handle(fn: () => Promise<Response>) {
  return fn().catch((e) => {
    if (e instanceof Response) return e;
    console.error(e);
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 500 });
  });
}

export function baseUrl(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL;
  const h = new Headers(req.headers);
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}
