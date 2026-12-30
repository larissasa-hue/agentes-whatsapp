"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { useRows, userId } from "@/lib/useData";
import { api, Empty, Field, Modal, PageHeader } from "@/components/ui";
import { TemplatePicker } from "@/components/templates";

const blank = { name: "", instance_id: "", agent_id: "", list_id: "", tpl: null as any, rtpl: null as any, min_delay_s: 60, max_delay_s: 180, daily_limit: 100, hour_start: 9, hour_end: 19, recontact_days: 30, max_attempts: 2 };
const STATUS: Record<string, string> = {
  rascunho: "bg-slate-100 text-slate-600", ativa: "bg-emerald-50 text-emerald-700", pausada: "bg-amber-50 text-amber-700", concluida: "bg-sky-50 text-sky-700",
};

function hydrate(c: any) {
  return {
    ...c, agent_id: c.agent_id ?? "",
    tpl: c.template_name ? { name: c.template_name, language: c.template_language, body: c.template_body ?? "", vars: c.template_vars ?? {} } : null,
    rtpl: c.recontact_template_name ? { name: c.recontact_template_name, language: c.recontact_template_language, body: c.recontact_template_body ?? "", vars: c.recontact_template_vars ?? {} } : null,
  };
}

export default function Campanhas() {
  const [rows, reload] = useRows("campaigns", "*, instances(name,status), agents(name), lists(name)");
  const [instances] = useRows("instances", "id,name,status,agent_id", { asc: true });
  const [agents] = useRows("agents", "id,name,segment");
  const [lists] = useRows("lists", "id,name");
  const [form, setForm] = useState<any>(null);
  const [stats, setStats] = useState<Record<string, any>>({});
  const [msg, setMsg] = useState("");

  useEffect(() => {
    rows.forEach(async (c: any) => {
      const count = async (f: (q: any) => any) => (await f(sb().from("contacts").select("id", { count: "exact", head: true }).eq("list_id", c.list_id))).count ?? 0;
      const [total, novo, interessado, conversando, optout] = await Promise.all([
        count((q) => q), count((q) => q.eq("stage", "novo")), count((q) => q.eq("stage", "interessado")),
        count((q) => q.eq("stage", "conversando")), count((q) => q.eq("stage", "optout")),
      ]);
      const { count: sent } = await sb().from("campaign_sends").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", "enviado");
      setStats((s) => ({ ...s, [c.id]: { total, novo, interessado, conversando, optout, sent: sent ?? 0 } }));
    });
  }, [rows]);

  async function save() {
    const { id, instances: _i, agents: _a, lists: _l, created_at, owner_id, tpl, rtpl, ...data } = form;
    data.agent_id = data.agent_id || null;
    Object.assign(data, {
      template_name: tpl?.name ?? null, template_language: tpl?.language ?? null, template_body: tpl?.body ?? null, template_vars: tpl?.vars ?? {},
      recontact_template_name: rtpl?.name ?? null, recontact_template_language: rtpl?.language ?? null, recontact_template_body: rtpl?.body ?? null, recontact_template_vars: rtpl?.vars ?? {},
    });
    for (const k of ["min_delay_s", "max_delay_s", "daily_limit", "hour_start", "hour_end", "recontact_days", "max_attempts"]) data[k] = Number(data[k]);
    if (data.min_delay_s < 30) data.min_delay_s = 30;
    if (data.max_delay_s < data.min_delay_s) data.max_delay_s = data.min_delay_s;
    if (id) await sb().from("campaigns").update(data).eq("id", id);
    else await sb().from("campaigns").insert({ ...data, owner_id: await userId() });
    setForm(null); reload();
  }
  async function setStatus(c: any, status: string) {
    await sb().from("campaigns").update({ status, ...(status === "ativa" ? { next_send_at: new Date().toISOString(), last_error: null } : {}) }).eq("id", c.id); reload();
  }
  async function sendNow(c: any) {
    setMsg("Enviando…");
    try {
      const d = await api(`/api/campaigns/${c.id}/run`, {});
      const r = d.log?.[0] ?? {};
      setMsg(r.sent ? `✅ Mensagem enviada para ${r.sent}` : r.error ? `❌ ${r.error}` : `ℹ️ ${r.skipped ?? r.waiting ?? (r.done ? "Campanha concluída" : "Nada para enviar agora")}`);
    } catch (e: any) { setMsg(`❌ ${e.message}`); }
    reload();
  }
  async function remove(c: any) { if (confirm(`Excluir a campanha ${c.name}?`)) { await sb().from("campaigns").delete().eq("id", c.id); reload(); } }

  const ready = instances.length && lists.length && agents.length;

  return (
    <>
      <PageHeader title="Campanhas" subtitle="O agente chama os contatos de uma lista pelo número escolhido, com intervalos e limites para proteger o número."
        action={<button className="btn-primary" disabled={!ready} onClick={() => setForm({ ...blank })}>+ Nova campanha</button>} />

      {msg && <div className="mb-4 flex items-center justify-between rounded-xl bg-white px-4 py-2.5 text-sm shadow-sm ring-1 ring-slate-200">{msg}<button className="text-slate-400" onClick={() => setMsg("")}>✕</button></div>}

      {rows.length === 0 ? (
        <Empty icon="🚀" title="Nenhuma campanha" text={ready ? "Crie uma campanha escolhendo número, agente e lista." : "Antes, conecte um número, crie um agente e importe uma lista."}
          action={ready ? <button className="btn-primary" onClick={() => setForm({ ...blank })}>Criar campanha</button> : undefined} />
      ) : (
        <div className="space-y-4">
          {rows.map((c: any) => {
            const s = stats[c.id];
            const pct = s?.total ? Math.round(((s.total - s.novo) / s.total) * 100) : 0;
            return (
              <div key={c.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2"><span className="font-semibold text-ink">{c.name}</span><span className={`badge ${STATUS[c.status]}`}>{c.status}</span></div>
                    <div className="mt-1 text-xs text-slate-500">📱 {c.instances?.name} · 🧠 {c.agents?.name ?? "agente do número"} · 📋 {c.lists?.name} · ✉️ {c.template_name ?? "sem modelo"}</div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {c.status === "ativa"
                      ? <><button className="btn-outline px-3 py-1.5" onClick={() => sendNow(c)}>Enviar próximo agora</button><button className="btn-outline px-3 py-1.5" onClick={() => setStatus(c, "pausada")}>⏸ Pausar</button></>
                      : <button className="btn-primary px-3 py-1.5" onClick={() => setStatus(c, "ativa")}>▶ {c.status === "rascunho" ? "Iniciar" : "Retomar"}</button>}
                    <button className="btn-ghost px-3 py-1.5" onClick={() => setForm(hydrate(c))}>Editar</button>
                    <button className="btn-danger px-3 py-1.5" onClick={() => remove(c)}>Excluir</button>
                  </div>
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} /></div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
                  {[["Contatos", s?.total], ["Enviadas", s?.sent], ["Na fila", s?.novo], ["Conversando", s?.conversando], ["Interessados", s?.interessado], ["Não contatar", s?.optout]].map(([l, v]) => (
                    <div key={l as string} className="rounded-xl bg-slate-50 py-2"><div className="text-base font-semibold text-ink">{v ?? "–"}</div><div className="text-slate-500">{l}</div></div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>⏱ {c.min_delay_s}–{c.max_delay_s}s entre envios</span><span>📆 até {c.daily_limit}/dia · {c.sent_today ?? 0} hoje</span>
                  <span>🕘 {c.hour_start}h–{c.hour_end}h, seg a sáb</span><span>🔁 retoma após {c.recontact_days} dias (máx. {c.max_attempts} tentativas)</span>
                  {c.status === "ativa" && <span>próximo envio: {new Date(c.next_send_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>}
                </div>
                {c.last_error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">Último erro: {c.last_error}</div>}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Editar campanha" : "Nova campanha"} wide>
        {form && (
          <div className="space-y-4">
            <Field label="Nome da campanha"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Consórcio imóvel – lista novembro" /></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Número que envia">
                <select className="input" value={form.instance_id} onChange={(e) => setForm({ ...form, instance_id: e.target.value, tpl: null, rtpl: null })}>
                  <option value="">Escolha…</option>
                  {instances.map((i: any) => <option key={i.id} value={i.id}>{i.name}{i.status !== "conectado" ? " (desconectado)" : ""}</option>)}
                </select>
              </Field>
              <Field label="Agente" hint="Vazio = usa o agente do número">
                <select className="input" value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
                  <option value="">Agente do número</option>
                  {agents.map((a: any) => <option key={a.id} value={a.id}>{a.name}{a.segment ? ` · ${a.segment}` : ""}</option>)}
                </select>
              </Field>
              <Field label="Lista de contatos">
                <select className="input" value={form.list_id} onChange={(e) => setForm({ ...form, list_id: e.target.value })}>
                  <option value="">Escolha…</option>
                  {lists.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="mb-1 text-sm font-medium text-slate-700">✉️ Primeira mensagem</div>
              <p className="mb-3 text-[11px] text-slate-500">Pela regra da Meta, a abertura é um modelo aprovado. Quando a pessoa responder, o agente assume a conversa. Crie modelos em Números → Modelos de mensagem.</p>
              <TemplatePicker instanceId={form.instance_id} value={form.tpl} onChange={(v) => setForm({ ...form, tpl: v })} />
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="mb-3 text-sm font-medium text-slate-700">🛡️ Proteção do número</div>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Intervalo mín. (s)"><input type="number" className="input" value={form.min_delay_s} onChange={(e) => setForm({ ...form, min_delay_s: e.target.value })} /></Field>
                <Field label="Intervalo máx. (s)"><input type="number" className="input" value={form.max_delay_s} onChange={(e) => setForm({ ...form, max_delay_s: e.target.value })} /></Field>
                <Field label="Limite por dia"><input type="number" className="input" value={form.daily_limit} onChange={(e) => setForm({ ...form, daily_limit: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Das (h)"><input type="number" className="input" value={form.hour_start} onChange={(e) => setForm({ ...form, hour_start: e.target.value })} /></Field>
                  <Field label="Até (h)"><input type="number" className="input" value={form.hour_end} onChange={(e) => setForm({ ...form, hour_end: e.target.value })} /></Field>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">A Meta limita quantas pessoas novas um número pode chamar por dia (começa em 250) e acompanha a qualidade: se muita gente bloquear ou denunciar, o número perde qualidade. Comece devagar. Envios só de segunda a sábado, no horário definido (Brasília).</p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="mb-3 text-sm font-medium text-slate-700">🔁 Quando a pessoa não quer conversar</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Voltar a chamar depois de (dias)"><input type="number" className="input" value={form.recontact_days} onChange={(e) => setForm({ ...form, recontact_days: e.target.value })} /></Field>
                <Field label="Máximo de tentativas por contato"><input type="number" className="input" value={form.max_attempts} onChange={(e) => setForm({ ...form, max_attempts: e.target.value })} /></Field>
              </div>
              <div className="mt-3"><TemplatePicker label="Modelo da retomada (opcional, senão usa o mesmo)" instanceId={form.instance_id} value={form.rtpl} onChange={(v) => setForm({ ...form, rtpl: v })} /></div>
              <p className="mt-2 text-[11px] text-slate-500">Se a pessoa disser que não tem interesse ou não responder, o agente para e só volta depois desse prazo, com outro modelo. Se ela pedir para não ser mais chamada, nunca mais recebe.</p>
            </div>
            <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" disabled={!form.name || !form.instance_id || !form.list_id || !form.tpl?.name} onClick={save}>Salvar</button></div>
          </div>
        )}
      </Modal>
    </>
  );
}
