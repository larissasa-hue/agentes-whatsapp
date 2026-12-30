import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { PUBLIC_SUPABASE_ANON, PUBLIC_SUPABASE_URL } from "../public-config";

export const SUPABASE_URL = PUBLIC_SUPABASE_URL;
export const SUPABASE_ANON = PUBLIC_SUPABASE_ANON;

/** Cliente com a sessão do usuário logado (respeita RLS). */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* chamado de Server Component: ignorar */
        }
      },
    },
  });
}

/** Cliente administrativo (service role) — só no servidor: webhook, disparador, Kapso. */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Falta a variável SUPABASE_SERVICE_ROLE_KEY");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Retorna o usuário logado ou null. */
export async function currentUser() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}
