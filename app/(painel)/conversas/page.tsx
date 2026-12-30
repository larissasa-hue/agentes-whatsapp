"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { sb } from "@/lib/supabase/browser";
import { useRows } from "@/lib/useData";
import { api, StageBadge, timeAgo } from "@/components/ui";
import { formatPhone } from "@/lib/phone";
import { TemplatePicker } from "@/components/templates";

const FILTERS = [
  { id: "todas", label: "Todas" },
  { id: "humano", label: "Precisa humano" },
  { id: "interessado", label: "Interessados" },
  { id: "ia", label: "Com IA" },
  { id: "encerrada", label: "Encerradas" },
];

export default function Page() {
  return <Suspense><Conversas /></Suspense>;
}

function Conversas() {
  const params = useSearchParams();
  const [instances] = useRows("instances", "id,name", { asc: true });
  const [convs, setConvs] = useState<any[]>([]);
  const [selId, setSelId] = useState<string | null>(params.get("c"));
  const [filter, setFilter] = useState(params.get("filtro") ?? "todas");
  const [inst, setInst] = useState("");
  const [q, setQ] = useState("");

  const loadConvs = useCallback(async () => {
    const { data } = await sb().from("conversations").select("*, instances(name), agents(name), contacts(stage)").order("last_message_at", { ascending: false }).limit(300);
    setConvs(data ?? []);
  }, []);

  useEffect(() => {
    loadConvs();
    const ch = sb().channel("convs").on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => loadConvs()).subscribe();
    const t = setInterval(loadConvs, 20000);
    return () => { sb().removeChannel(ch); clearInterval(t); };
  }, [loadConvs]);

  const shown = useMemo(() => convs.filter((c) => {
    if (inst && c.instance_id !== inst) return false;
    if (q && !(`${c.name} ${c.phone}`.toLowerCase().includes(q.toLowerCase()))) return false;
    if (filter === "humano") return c.status === "precisa_humano";
    if (filter === "interessado") return c.outcome === "interessado";
    if (filter === "ia") return c.ai_enabled && c.status !== "encerrada";
    if (filter === "encerrada") return c.status === "encerrada";
    return true;
  }), [convs, filter, inst, q]);

  const sel = convs.find((c) => c.id === selId);

  return (
    <div className="flex h-[calc(100vh-57px)] lg:h-screen">
      <div className={`flex w-full flex-col border-r border-slate-200 bg-white md:w-[340px] ${sel ? "hidden md:flex" : ""}`}>
        <div className="space-y-2 border-b border-slate-100 p-3">
          <div className="flex items-center justify-between"><h1 className="text-lg font-semibold text-ink">Conversas</h1><span className="text-xs text-slate-400">ao vivo ●</span></div>
          <input className="input py-1.5" placeholder="Buscar nome ou número" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input py-1.5" value={inst} onChange={(e) => setInst(e.target.value)}>
            <option value="">Todos os números</option>
            {instances.map((i: any) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((f) => <button key={f.id} onClick={() => setFilter(f.id)} className={`badge ${filter === f.id ? "bg-ink text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{f.label}</button>)}
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {shown.length === 0 && <li className="p-6 text-center text-sm text-slate-400">Nenhuma conversa.</li>}
          {shown.map((c) => (
            <li key={c.id}>
              <button onClick={() => setSelId(c.id)} className={`flex w-full items-center gap-3 border-b border-slate-50 px-3 py-3 text-left transition ${selId === c.id ? "bg-brand-50" : "hover:bg-slate-50"}`}>
                <Avatar name={c.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-800">{c.name || formatPhone(c.phone)}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(c.last_message_at)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs text-slate-500">{c.last_message}</span>
                    {c.unread > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand-500 px-1 text-[10px] font-semibold text-white">{c.unread}</span>}
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className="text-[10px] text-slate-400">{c.instances?.name}</span>
                    {c.status === "precisa_humano" && <span className="badge bg-amber-100 text-amber-800">humano</span>}
                    {c.outcome === "interessado" && <span className="badge bg-emerald-100 text-emerald-700">🔥</span>}
                    {c.ai_enabled && c.status !== "encerrada" && <span className="badge bg-violet-50 text-violet-700">IA</span>}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {sel ? <Chat key={sel.id} conv={sel} onBack={() => setSelId(null)} onChange={loadConvs} /> : (
        <div className="chat-bg hidden flex-1 items-center justify-center md:flex">
          <div className="rounded-2xl bg-white/80 px-6 py-5 text-center text-sm text-slate-500 shadow-sm">💬 Escolha uma conversa para acompanhar o agente.</div>
        </div>
      )}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const n = (name || "?").trim();
  const hue = [...n].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
  return <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white" style={{ background: `hsl(${hue} 45% 55%)` }}>{n[0]?.toUpperCase()}</span>;
}

const SENDER: Record<string, string> = { ia: "🧠 IA", campanha: "🚀 Campanha", humano: "👤 Você", contato: "" };

function Chat({ conv, onBack, onChange }: { conv: any; onBack: () => void; onChange: () => void }) {
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tpl, setTpl] = useState<any>(null);
  const end = useRef<HTMLDivElement>(null);
  const lastIn = conv.last_inbound_at ? new Date(conv.last_inbound_at).getTime() : 0;
  const hoursLeft = lastIn ? 24 - (Date.now() - lastIn) / 3600000 : 0;
  const open = hoursLeft > 0.02;

  const load = useCallback(async () => {
    const { data } = await sb().from("messages").select("*").eq("conversation_id", conv.id).order("created_at").limit(500);
    setMsgs(data ?? []);
  }, [conv.id]);

  useEffect(() => {
    load();
    if (conv.unread) sb().from("conversations").update({ unread: 0 }).eq("id", conv.id).then(() => onChange());
    const ch = sb().channel(`msgs-${conv.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conv.id}` }, (p: any) => {
        setMsgs((m) => (m.some((x) => x.id === p.new.id) ? m : [...m, p.new]));
      }).subscribe();
    const t = setInterval(load, 15000);
    return () => { sb().removeChannel(ch); clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);
  useEffect(() => end.current?.scrollIntoView(), [msgs.length]);

  async function patch(p: any) { await sb().from("conversations").update(p).eq("id", conv.id); onChange(); }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (!text.trim()) return;
    setBusy(true); setErr("");
    try { await api("/api/messages/send", { conversation_id: conv.id, text }); setText(""); load(); onChange(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function sendTpl() {
    setBusy(true); setErr("");
    try { await api("/api/messages/send", { conversation_id: conv.id, template: tpl }); setTpl(null); load(); onChange(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  let lastDay = "";
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <button className="btn-ghost px-2 md:hidden" onClick={onBack}>←</button>
        <Avatar name={conv.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 truncate font-medium text-ink">{conv.name || formatPhone(conv.phone)} {conv.contacts?.stage && <StageBadge stage={conv.contacts.stage} />}</div>
          <div className="truncate text-xs text-slate-500">{formatPhone(conv.phone)} · via {conv.instances?.name}{conv.agents?.name ? ` · agente ${conv.agents.name}` : ""}</div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-xs">
          <span className={conv.ai_enabled ? "font-medium text-violet-700" : "text-slate-500"}>{conv.ai_enabled ? "🧠 IA atendendo" : "👤 Atendimento manual"}</span>
          <input type="checkbox" className="accent-violet-600" checked={conv.ai_enabled}
            onChange={(e) => patch({ ai_enabled: e.target.checked, ...(e.target.checked ? { status: "aberta" } : {}) })} />
        </label>
        {conv.status === "precisa_humano"
          ? <button className="btn-outline px-3 py-1.5 text-xs" onClick={() => patch({ status: "aberta" })}>✓ Resolvido</button>
          : conv.status !== "encerrada" && <button className="btn-ghost hidden px-3 py-1.5 text-xs sm:inline-flex" onClick={() => patch({ status: "encerrada", ai_enabled: false })}>Encerrar</button>}
      </div>

      {conv.status === "precisa_humano" && <div className="bg-amber-50 px-4 py-2 text-xs text-amber-800">⚠️ O agente pediu ajuda humana nesta conversa{conv.outcome === "interessado" ? " — lead interessado 🔥" : ""}.</div>}
      {conv.outcome === "sem_interesse" && <div className="bg-orange-50 px-4 py-2 text-xs text-orange-800">A pessoa disse que não tem interesse agora. O agente parou e volta a chamar no prazo da campanha.</div>}
      {conv.outcome === "optout" && <div className="bg-red-50 px-4 py-2 text-xs text-red-700">A pessoa pediu para não ser mais chamada. Ela não recebe mais mensagens de campanha.</div>}

      <div className="chat-bg flex-1 space-y-1 overflow-y-auto px-4 py-4 sm:px-10">
        {msgs.map((m) => {
          const day = new Date(m.created_at).toLocaleDateString("pt-BR");
          const showDay = day !== lastDay; lastDay = day;
          const out = m.direction === "out";
          return (
            <div key={m.id}>
              {showDay && <div className="my-3 text-center"><span className="rounded-lg bg-white/90 px-3 py-1 text-[11px] text-slate-500 shadow-sm">{day}</span></div>}
              <div className={`flex ${out ? "justify-end" : ""}`}>
                <div className={`max-w-[75%] rounded-lg px-2.5 pb-1 pt-1.5 text-[13.5px] shadow-sm ${out ? (m.sender === "humano" ? "bg-sky-100" : "bg-[#d9fdd3]") : "bg-white"}`}>
                  {out && SENDER[m.sender] && <div className="mb-0.5 text-[10px] font-medium text-slate-500">{SENDER[m.sender]}</div>}
                  <div className="whitespace-pre-wrap break-words text-slate-800">{m.content}</div>
                  <div className="mt-0.5 text-right text-[10px] text-slate-400">{new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{out && " ✓✓"}</div>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      {open ? (
      <>
      {hoursLeft < 3 && <div className="bg-amber-50 px-4 py-1 text-[11px] text-amber-700">⏳ A janela de 24h fecha em {hoursLeft < 1 ? `${Math.round(hoursLeft * 60)} min` : `${hoursLeft.toFixed(1)} h`}. Depois disso, só com modelo aprovado.</div>}
      <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 bg-slate-50 p-3">
        <textarea rows={1} className="input max-h-32 min-h-10 resize-none" placeholder={conv.ai_enabled ? "Escreva para assumir a conversa (a IA pausa)…" : "Escreva uma mensagem…"}
          value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
        <button className="btn-primary h-10 w-10 shrink-0 rounded-full p-0" disabled={busy || !text.trim()}>➤</button>
      </form>
      </>
      ) : (
        <div className="space-y-2 border-t border-slate-200 bg-slate-50 p-3">
          <p className="text-xs text-slate-500">🔒 A pessoa não respondeu nas últimas 24h. Pela regra da Meta, para falar com ela agora envie um <b>modelo aprovado</b>.</p>
          <TemplatePicker instanceId={conv.instance_id} value={tpl} onChange={setTpl} label="Modelo" />
          <div className="flex justify-end"><button className="btn-primary px-4 py-1.5" disabled={busy || !tpl?.name} onClick={sendTpl}>{busy ? "Enviando…" : "Enviar modelo"}</button></div>
        </div>
      )}
      {err && <div className="bg-red-50 px-4 py-1.5 text-xs text-red-600">{err}</div>}
    </div>
  );
}
