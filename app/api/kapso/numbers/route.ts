import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { handle, requireUser } from "@/lib/api";
import { listNumbers } from "@/lib/kapso-platform";

/** Números já conectados no seu projeto Kapso (para importar no painel). */
export async function GET() {
  return handle(async () => {
    await requireUser();
    const nums = await listNumbers();
    const { data: used } = await supabaseAdmin().from("instances").select("external_id,name").not("external_id", "is", null);
    return NextResponse.json({
      numbers: nums.map((n) => ({ ...n, in_panel: (used ?? []).find((u: any) => u.external_id === n.phone_number_id)?.name ?? null })),
    });
  });
}
