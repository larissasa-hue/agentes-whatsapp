"use client";
import { useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { useRows, userId } from "@/lib/useData";
import { api, Empty, Field, Modal, PageHeader } from "@/components/ui";

const MODELOS: Record<string, any> = {
  Consórcio: {
    name: "Ana", segment: "Consórcio",
    persona: "Consultora de consórcio simpática e paciente. Explica sem pressa, em linguagem simples, e nunca pressiona. Usa no máximo um emoji por mensagem.",
    goal: "Descobrir o que a pessoa quer conquistar (imóvel, carro, moto, serviço), o valor aproximado da carta de crédito e a parcela que cabe no bolso. Quando houver interesse, oferecer uma simulação com um especialista.",
    knowledge: "O QUE É: consórcio é uma compra planejada em grupo, sem juros. Paga-se uma taxa de administração diluída nas parcelas.\nCONTEMPLAÇÃO: por sorteio mensal ou por lance (o cliente oferece antecipar parcelas).\nVANTAGENS: sem juros, parcelas menores que financiamento, pode usar FGTS em imóvel (conforme regras), carta de crédito à vista para negociar.\n\n[Cole aqui: administradoras, valores de carta, prazos, taxas, regras de lance e promoções do cliente]",
    opening_template: "",
  },
  Celulares: {
    name: "Leo", segment: "Celulares",
    persona: "Vendedor jovem, animado e objetivo. Entende de tecnologia e explica as diferenças entre aparelhos sem complicar.",
    goal: "Entender o uso da pessoa (fotos, jogos, trabalho), orçamento e preferência de marca, e indicar 1 ou 2 modelos do estoque. Quando houver interesse, passar para fechamento.",
    knowledge: "[Cole aqui: modelos em estoque, preços à vista e parcelado, condições de pagamento, garantia, troca/usado como parte do pagamento, prazo de entrega e endereço da loja]",
    opening_template: "",
  },
};
const blank = { name: "", segment: "", client_id: "", persona: "", goal: "", knowledge: "", opening_template: "", active: true };

export default function Agentes() {
  const [rows, reload] = useRows("agents", "*, clients(name), instances(id)");
  const [clients] = useRows("clients", "id,name,segment");
  const [form, setForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { id, clients: _c, instances: _i, created_at, owner_id, ...data } = form;
    data.client_id = data.client_id || null;
    if (id) await sb().from("agents").update(data).eq("id", id);
    else {
      const { data: d } = await sb().from("agents").insert({ ...data, owner_id: await userId() }).select().single();
      setForm({ ...form, id: d?.id });
    }
    setBusy(false); reload();
  }
  async function remove(a: any) { if (confirm(`Excluir o agente ${a.name}?`)) { await sb().from("agents").delete().eq("id", a.id); reload(); } }

  return (
    <>
      <PageHeader title="Agentes" subtitle="Cada agente tem um segmento, um jeito de falar e o conhecimento que você colocar nele."
        action={<button className="btn-primary" onClick={() => setForm({ ...blank })}>+ Novo agente</button>} />

      {rows.length === 0 ? (
        <div className="space-y-4">
          <Empty icon="🧠" title="Crie seu primeiro agente" text="Comece por um modelo pronto e depois complete com as informações do seu cliente." />
          <div className="grid gap-4 md:grid-cols-2">
            {Object.entries(MODELOS).map(([k, m]) => (
              <button key={k} onClick={() => setForm({ ...blank, ...m })} className="card p-5 text-left transition hover:border-brand-500">
                <div className="text-2xl">{k === "Consórcio" ? "🏠" : "📲"}</div>
                <div className="mt-2 font-semibold text-ink">Modelo: {k}</div>
                <p className="mt-1 text-sm text-slate-500">{m.goal}</p>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {rows.map((a: any) => (
            <div key={a.id} className="card flex flex-col p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-violet-50 text-lg font-semibold text-violet-700">{a.name[0]}</span>
                <div className="min-w-0">
                  <div className="font-semibold text-ink">{a.name}</div>
                  <div className="text-xs text-slate-500">{a.segment || "Sem segmento"}{a.clients?.name ? ` · ${a.clients.name}` : ""}</div>
                </div>
                {!a.active && <span className="badge ml-auto bg-slate-100 text-slate-500">pausado</span>}
              </div>
              <p className="mt-3 line-clamp-3 flex-1 text-sm text-slate-500">{a.goal || a.persona || "—"}</p>
              <div className="mt-3 text-xs text-slate-400">{a.knowledge.length.toLocaleString("pt-BR")} caracteres de conhecimento · {a.instances?.length ?? 0} número(s)</div>
              <div className="mt-4 flex justify-end gap-1 border-t border-slate-100 pt-3">
                <button className="btn-danger px-3 py-1.5" onClick={() => remove(a)}>Excluir</button>
                <button className="btn-outline px-3 py-1.5" onClick={() => setForm({ ...a, client_id: a.client_id ?? "" })}>Editar e testar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? `Agente · ${form.name}` : "Novo agente"} wide>
        {form && (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-3">
              {!form.id && (
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="text-slate-500">Começar com modelo:</span>
                  {Object.keys(MODELOS).map((k) => <button key={k} className="badge bg-slate-100 text-slate-700 hover:bg-slate-200" onClick={() => setForm({ ...form, ...MODELOS[k] })}>{k}</button>)}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Nome do agente"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Ana" /></Field>
                <Field label="Segmento"><input className="input" value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })} placeholder="Consórcio" /></Field>
              </div>
              <Field label="Cliente">
                <select className="input" value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })}>
                  <option value="">— geral —</option>
                  {clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Jeito de falar (persona)"><textarea className="input min-h-16" value={form.persona} onChange={(e) => setForm({ ...form, persona: e.target.value })} /></Field>
              <Field label="Objetivo da conversa"><textarea className="input min-h-16" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} /></Field>
              <Field label="Conhecimento" hint="Tudo que o agente pode afirmar: produtos, preços, regras, perguntas frequentes. Ele não inventa nada fora disso.">
                <textarea className="input min-h-48 font-mono text-xs" value={form.knowledge} onChange={(e) => setForm({ ...form, knowledge: e.target.value })} />
              </Field>
              <label className="btn-outline cursor-pointer px-3 py-1.5 text-xs">
                📎 Adicionar arquivo de texto (.txt, .md, .csv)
                <input type="file" accept=".txt,.md,.csv" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0]; if (!f) return;
                  const t = await f.text();
                  setForm({ ...form, knowledge: (form.knowledge ? form.knowledge + "\n\n" : "") + `### ${f.name}\n` + t });
                }} />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" className="accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Agente ativo
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button className="btn-ghost" onClick={() => setForm(null)}>Fechar</button>
                <button className="btn-primary" disabled={!form.name || busy} onClick={save}>{busy ? "Salvando…" : "Salvar"}</button>
              </div>
            </div>
            <Tester agent={form} />
          </div>
        )}
      </Modal>
    </>
  );
}

function Tester({ agent }: { agent: any }) {
  const [msgs, setMsgs] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [msgs, busy]);

  async function run(next: typeof msgs, opening = false) {
    setBusy(true); setErr("");
    try {
      const d = await api("/api/agents/test", { agent, messages: next, opening });
      setMsgs([...next, ...d.parts.map((p: string) => ({ role: "assistant" as const, content: p }))]);
      setOutcome(d.outcome);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="flex h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200">
      <div className="flex items-center justify-between bg-[#075e54] px-4 py-2.5 text-white">
        <div className="text-sm font-medium">🧪 Testar {agent.name || "agente"}</div>
        <button className="text-xs opacity-80 hover:opacity-100" onClick={() => { setMsgs([]); setOutcome(null); }}>limpar</button>
      </div>
      <div className="chat-bg flex-1 space-y-1.5 overflow-y-auto p-3">
        {msgs.length === 0 && (
          <div className="mt-10 text-center text-xs text-slate-500">
            Simule uma conversa (nada é enviado no WhatsApp).<br />
            <button className="btn-outline mt-3 px-3 py-1 text-xs" onClick={() => run([], true)} disabled={busy}>Sugerir texto para modelo de abertura</button>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : ""}`}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-2.5 py-1.5 text-[13px] shadow-sm ${m.role === "user" ? "bg-[#d9fdd3]" : "bg-white"}`}>{m.content}</div>
          </div>
        ))}
        {busy && <div className="w-12 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-400 shadow-sm">• • •</div>}
        {outcome && <div className="text-center"><span className="badge bg-amber-100 text-amber-800">resultado detectado: {outcome}</span></div>}
        {err && <div className="rounded bg-red-50 p-2 text-xs text-red-600">{err}</div>}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t border-slate-200 bg-slate-50 p-2" onSubmit={(e) => {
        e.preventDefault(); if (!text.trim() || busy) return;
        const next = [...msgs, { role: "user" as const, content: text.trim() }]; setMsgs(next); setText(""); run(next);
      }}>
        <input className="input py-1.5" placeholder="Escreva como se fosse o cliente…" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn-primary px-3" disabled={busy}>➤</button>
      </form>
    </div>
  );
}
