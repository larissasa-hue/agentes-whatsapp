"use client";
import { useEffect, useState } from "react";
import { api, Field, Modal } from "./ui";

export type Tpl = { id: string; name: string; language: string; status: string; category: string; body: string; vars: string[]; header?: string; headerFormat?: string };

const STATUS: Record<string, [string, string]> = {
  APPROVED: ["bg-emerald-50 text-emerald-700", "Aprovado"],
  PENDING: ["bg-amber-50 text-amber-700", "Em análise"],
  REJECTED: ["bg-red-50 text-red-700", "Recusado"],
};

export const VAR_SOURCES = [
  ["primeiro_nome", "Primeiro nome do contato"],
  ["nome", "Nome completo do contato"],
  ["agente", "Nome do agente"],
  ["empresa", "Nome do cliente/empresa"],
  ["observacao", "Observação do contato"],
  ["texto", "Texto fixo…"],
];

export function useTemplates(instanceId?: string) {
  const [list, setList] = useState<Tpl[] | null>(null);
  const [err, setErr] = useState("");
  const load = () => {
    if (!instanceId) { setList([]); return; }
    setList(null); setErr("");
    api(`/api/instances/${instanceId}/templates`).then((d) => setList(d.templates)).catch((e) => { setErr(e.message); setList([]); });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [instanceId]);
  return { list, err, reload: load };
}

/** Escolha de modelo aprovado + mapeamento das variáveis. value = {name, language, body, vars} */
export function TemplatePicker({ instanceId, value, onChange, label = "Modelo aprovado" }: { instanceId?: string; value: any; onChange: (v: any) => void; label?: string }) {
  const { list, err } = useTemplates(instanceId);
  const approved = (list ?? []).filter((t) => t.status === "APPROVED" && (!t.headerFormat || t.headerFormat === "TEXT") && !(t.header && /\{\{/.test(t.header)));
  const cur = approved.find((t) => t.name === value?.name && t.language === value?.language);
  const vars: string[] = cur?.vars ?? [...new Set([...(value?.body ?? "").matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m: any) => m[1]))];

  const preview = (value?.body ?? "").replace(/\{\{\s*([\w]+)\s*\}\}/g, (_: string, n: string) => {
    const m = value?.vars?.[n] ?? { source: "primeiro_nome" };
    return m.source === "texto" ? m.value || "…" : `[${VAR_SOURCES.find((s) => s[0] === m.source)?.[1] ?? n}]`;
  });

  return (
    <div className="space-y-2">
      <Field label={label}>
        <select className="input" value={value?.name ? `${value.name}|${value.language}` : ""} disabled={!instanceId}
          onChange={(e) => {
            if (!e.target.value) return onChange(null);
            const t = approved.find((x) => `${x.name}|${x.language}` === e.target.value)!;
            onChange({ name: t.name, language: t.language, body: t.body, vars: Object.fromEntries(t.vars.map((v, i) => [v, { source: i === 0 ? "primeiro_nome" : "agente" }])) });
          }}>
          <option value="">{!instanceId ? "Escolha o número primeiro" : list === null ? "Carregando modelos…" : approved.length ? "Escolha…" : "Nenhum modelo aprovado ainda"}</option>
          {approved.map((t) => <option key={t.id} value={`${t.name}|${t.language}`}>{t.name} ({t.language}) · {t.category === "MARKETING" ? "marketing" : t.category === "UTILITY" ? "utilidade" : t.category}</option>)}
        </select>
      </Field>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {value?.name && (
        <>
          {vars.map((v) => {
            const m = value.vars?.[v] ?? { source: "primeiro_nome" };
            return (
              <div key={v} className="grid grid-cols-[90px_1fr] items-center gap-2 text-sm">
                <code className="rounded bg-slate-100 px-2 py-1 text-xs">{`{{${v}}}`}</code>
                <div className="flex gap-2">
                  <select className="input py-1.5" value={m.source} onChange={(e) => onChange({ ...value, vars: { ...value.vars, [v]: { ...m, source: e.target.value } } })}>
                    {VAR_SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  {m.source === "texto" && <input className="input py-1.5" value={m.value ?? ""} onChange={(e) => onChange({ ...value, vars: { ...value.vars, [v]: { ...m, value: e.target.value } } })} />}
                </div>
              </div>
            );
          })}
          <div className="rounded-xl bg-[#d9fdd3] px-3 py-2 text-[13px] whitespace-pre-wrap text-slate-800 shadow-sm">{preview}</div>
        </>
      )}
    </div>
  );
}

/** Lista e cria modelos de mensagem do número. */
export function TemplatesModal({ inst, onClose }: { inst: any; onClose: () => void }) {
  const { list, err, reload } = useTemplates(inst.id);
  const [form, setForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const vars = form ? [...new Set([...(form.body as string).matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]))] : [];

  async function create() {
    setBusy(true); setMsg("");
    try {
      await api(`/api/instances/${inst.id}/templates`, form);
      setMsg("✅ Enviado para aprovação da Meta. Costuma levar de alguns minutos a algumas horas.");
      setForm(null); reload();
    } catch (e: any) { setMsg(`❌ ${e.message}`); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={`Modelos de mensagem · ${inst.name}`} wide>
      <p className="mb-4 text-sm text-slate-500">
        Pela regra da Meta, a <b>primeira mensagem</b> para quem não falou com você nas últimas 24h precisa ser um <b>modelo aprovado</b>.
        Depois que a pessoa responde, o agente conversa livremente por 24 horas.
      </p>
      {msg && <div className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">{msg}</div>}

      {form ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nome (sem espaços)" hint="Ex.: abertura_consorcio"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Categoria">
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="MARKETING">Marketing (prospecção)</option>
                <option value="UTILITY">Utilidade (atendimento/aviso)</option>
              </select>
            </Field>
            <Field label="Idioma">
              <select className="input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                <option value="pt_BR">Português (BR)</option><option value="es">Espanhol</option><option value="en_US">Inglês</option>
              </select>
            </Field>
          </div>
          <Field label="Texto da mensagem" hint="Use {{1}}, {{2}}… onde entram dados do contato. Ex.: Oi {{1}}, aqui é a {{2}} da Consórcio Prime…">
            <textarea className="input min-h-28" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </Field>
          {vars.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {vars.map((v, i) => (
                <Field key={v} label={`Exemplo para {{${v}}}`}>
                  <input className="input" value={form.examples[i] ?? ""} placeholder={i === 0 ? "Maria" : "Ana"} onChange={(e) => { const ex = [...form.examples]; ex[i] = e.target.value; setForm({ ...form, examples: ex }); }} />
                </Field>
              ))}
            </div>
          )}
          <Field label="Rodapé (opcional)" hint="Ex.: Responda SAIR para não receber mais"><input className="input" value={form.footer} onChange={(e) => setForm({ ...form, footer: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" disabled={busy || !form.name || !form.body} onClick={create}>{busy ? "Enviando…" : "Enviar para aprovação"}</button></div>
        </div>
      ) : (
        <button className="btn-primary mb-4" onClick={() => setForm({ name: "", category: "MARKETING", language: "pt_BR", body: "Oi {{1}}, tudo bem? Aqui é a {{2}}. ", examples: ["Maria", "Ana"], footer: "Responda SAIR para não receber mais mensagens" })}>+ Novo modelo</button>
      )}

      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}
      <div className="mt-2 max-h-[45vh] space-y-2 overflow-y-auto">
        {list === null && <p className="text-sm text-slate-400">Carregando…</p>}
        {list?.length === 0 && !err && <p className="text-sm text-slate-400">Nenhum modelo ainda.</p>}
        {list?.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-medium text-slate-800">{t.name} <span className="text-xs font-normal text-slate-400">· {t.language} · {t.category}</span></div>
              <span className={`badge ${STATUS[t.status]?.[0] ?? "bg-slate-100 text-slate-600"}`}>{STATUS[t.status]?.[1] ?? t.status}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-500">{t.body}</p>
          </div>
        ))}
      </div>
    </Modal>
  );
}
