import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { handle } from "@/lib/api";

/** Cria a conta de administrador. Só funciona enquanto não existir nenhum usuário. */
export async function POST(req: Request) {
  return handle(async () => {
    const { email, password } = await req.json();
    if (!email || !password || password.length < 8)
      return NextResponse.json({ error: "Informe e-mail e senha (mínimo 8 caracteres)." }, { status: 400 });
    const db = supabaseAdmin();
    const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1 });
    if ((list?.users?.length ?? 0) > 0)
      return NextResponse.json({ error: "Já existe uma conta de administrador. Faça login." }, { status: 403 });
    const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  });
}

export async function GET() {
  return handle(async () => {
    const db = supabaseAdmin();
    const { data } = await db.auth.admin.listUsers({ page: 1, perPage: 1 });
    return NextResponse.json({ open: (data?.users?.length ?? 0) === 0 });
  });
}
