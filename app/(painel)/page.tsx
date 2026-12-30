"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { PageHeader, StatusDot, timeAgo } from "@/components/ui";
import { formatPhone } from "@/lib/phone";

export default function Home() {
  const [s, setS] = useState<any>(null);

  useEffect(() => {
    const db = sb();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const c = (t: string, f?: (q: any) => any) => {
      let q = db.from(t).select("id", { count: "exact", head: true });
      if (f) q = f(q);
      return q.then((r: any) => r.count ?? 0);
    };
    Promise.all([
      c("clients"), c("agents"), c("lists"), c("contacts"), c("campaigns"),
      db.from("instances").select("*").order("created_at"),
      c("messages", (q) => q.eq("direction", "out").gte("created_at", today.toISOString())),
      c("messages", (q) => q.eq("direction", "in").gte("created_at", today.toISOString())),
      c("contacts", (q) => q.eq("stage", "interessado")),
      c("conversations", (q) => q.eq("status", "precisa_humano")),
      c("campaigns", (q) => q.eq("status", "ativa")),
      db.from("conversations").select("*").order("last_message_at", { ascending: false }).limit(6),
    ]).then(([clients, agents, lists, contacts, campaigns, inst, out, inn, hot, human, active, recent]: any[]) =>
      setS({ clients, agents, lists, contacts, campaigns, instances: inst.data ?? [], out, inn, hot, human, active, recent: recent.data ?? [] })
    );
  }, []);

  if (!s) return <div className="animate-pulse text-sm text-slate-400">Carregando…</div>;
  const connected = s.instances.filter((i: any) => i.status === "conectado").length;

  const steps = [
    { done: s.clients > 0, label: "Cadastre um cliente", href: "/clientes", hint: "Ex.: a empresa de consórcio" },
    { done: s.agents > 0, label: "Crie o agente do segmento", href: "/agentes", hint: "Coloque o conhecimento dele" },
    { done: connected > 0, label: "Conecte um número", href: "/numeros", hint: "Leia o QR code no WhatsApp" },
    { done: s.contacts > 0, label: "Importe uma lista de contatos", href: "/listas", hint: "Cole ou envie um CSV" },
    { done: s.campaigns > 0, label: "Crie e inicie uma campanha", href: "/campanhas", hint: "O agente começa a chamar" },
  ];
  const allDone = steps.every((x) => x.done);

  return (
    <>
      <PageHeader title="Início" subtitle="Visão geral dos seus agentes, números e conversas." />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Números conectados", `${connected}/${s.instances.length}`, "📱"],
          ["Mensagens enviadas hoje", s.out, "📤"],
          ["Respostas recebidas hoje", s.inn, "📥"],
          ["Leads interessados", s.hot, "🔥"],
        ].map(([l, v, i]) => (
          <div key={l as string} className="card p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">{l}<span>{i}</span></div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-ink">{v}</div>
          </div>
        ))}
      </div>

      {s.human > 0 && (
        <Link href="/conversas?filtro=humano" className="mt-4 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-800 hover:bg-amber-100">
          <span>⚠️ <b>{s.human}</b> conversa(s) aguardando atendimento humano</span><span>Ver →</span>
        </Link>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          {!allDone && (
            <div className="card p-5">
              <h2 className="font-semibold text-ink">Primeiros passos</h2>
              <ol className="mt-3 space-y-1">
                {steps.map((x, i) => (
                  <li key={x.label}>
                    <Link href={x.href} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50">
                      <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${x.done ? "bg-brand-500 text-white" : "border border-slate-300 text-slate-400"}`}>{x.done ? "✓" : i + 1}</span>
                      <span className={`flex-1 text-sm ${x.done ? "text-slate-400 line-through" : "text-slate-700"}`}>{x.label}</span>
                      <span className="text-xs text-slate-400">{x.hint}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="card">
            <div className="flex items-center justify-between px-5 pt-5"><h2 className="font-semibold text-ink">Conversas recentes</h2><Link href="/conversas" className="text-xs text-brand-700 hover:underline">Abrir conversas →</Link></div>
            <ul className="mt-2 divide-y divide-slate-100">
              {s.recent.length === 0 && <li className="px-5 py-6 text-sm text-slate-400">Nenhuma conversa ainda.</li>}
              {s.recent.map((c: any) => (
                <li key={c.id}>
                  <Link href={`/conversas?c=${c.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-sm font-medium text-slate-600">{(c.name || "?")[0]?.toUpperCase()}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">{c.name || formatPhone(c.phone)}</div>
                      <div className="truncate text-xs text-slate-500">{c.last_message}</div>
                    </div>
                    <span className="text-[11px] text-slate-400">{timeAgo(c.last_message_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="space-y-6 lg:col-span-2">
          <div className="card p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-ink">Números</h2><Link href="/numeros" className="text-xs text-brand-700 hover:underline">Gerenciar →</Link></div>
            <ul className="mt-3 space-y-2">
              {s.instances.length === 0 && <li className="text-sm text-slate-400">Nenhum número conectado.</li>}
              {s.instances.map((i: any) => (
                <li key={i.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                  <div><div className="text-sm font-medium">{i.name}</div><div className="text-xs text-slate-500">{i.phone ? formatPhone(i.phone) : "—"}</div></div>
                  <StatusDot status={i.status} />
                </li>
              ))}
            </ul>
          </div>
          <div className="card grid grid-cols-3 divide-x divide-slate-100 p-0 text-center">
            {[["Clientes", s.clients], ["Agentes", s.agents], ["Campanhas ativas", s.active]].map(([l, v]) => (
              <div key={l as string} className="p-4"><div className="text-xl font-semibold text-ink">{v}</div><div className="text-[11px] text-slate-500">{l}</div></div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
