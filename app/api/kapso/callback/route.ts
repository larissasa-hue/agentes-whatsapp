import { baseUrl } from "@/lib/api";
import { callbackSig, completeConnection } from "@/lib/connect";

/** Página pública para onde o Kapso manda a pessoa depois de conectar o WhatsApp. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const instance = u.searchParams.get("instance") ?? "";
  const ok = instance && u.searchParams.get("sig") === callbackSig(instance);
  const pnid = u.searchParams.get("phone_number_id");
  let title = "WhatsApp conectado! ✅";
  let text = "Tudo certo. Você já pode fechar esta página.";
  if (!ok) { title = "Link inválido"; text = "Peça um novo link de conexão."; }
  else if (u.searchParams.get("falhou") || u.searchParams.get("status") === "failed" || !pnid) {
    title = "Não foi possível conectar"; text = "A conexão não foi concluída. Peça um novo link e tente de novo.";
  } else {
    try { await completeConnection(instance, pnid, baseUrl(req)); }
    catch (e: any) { title = "Quase lá"; text = `O WhatsApp foi conectado, mas o painel avisou: ${e.message}`; }
  }
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0;color:#0f172a}
.c{background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:40px;max-width:380px;text-align:center;box-shadow:0 1px 2px rgba(0,0,0,.04)}h1{font-size:22px;margin:0 0 8px}p{color:#64748b;margin:0}</style></head>
<body><div class="c"><h1>${title}</h1><p>${text.replace(/</g, "&lt;")}</p></div></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
