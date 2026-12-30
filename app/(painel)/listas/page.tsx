"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { useRows, userId } from "@/lib/useData";
import { Empty, Field, Modal, PageHeader, STAGES, StageBadge, timeAgo } from "@/components/ui";
import { formatPhone, normalizePhone } from "@/lib/phone";

function parseContacts(text: string) {
  const out: { name: string; phone: string; notes: string }[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = line.split(/[;,\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const idx = cols.findIndex((c) => c.replace(/\D/g, "").length >= 10);
    if (idx < 0) continue;
    const phone = normalizePhone(cols[idx]);
    if (phone.length < 12 || seen.has(phone)) continue;
    seen.add(phone);
    const rest = cols.filter((_, i) => i !== idx);
    out.push({ phone, name: rest[0] ?? "", notes: rest.slice(1).filter(Boolean).join(" · ") });
  }
  return out;
}

export default function Listas() {
  const [lists, reloadLists] = useRows("lists", "*, clients(name), contacts(count)");
  const [clients] = useRows("clients", "id,name");
  const [sel, setSel] = useState<string | null>(null);
  const [newList, setNewList] = useState<any>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => { if (!sel && lists[0]) setSel((lists[0] as any).id); }, [lists, sel]);
  const current: any = lists.find((l: any) => l.id === sel);

  async function createList() {
    const { data } = await sb().from("lists").insert({ name: newList.name, client_id: newList.client_id || null, owner_id: await userId() }).select().single();
    setNewList(null); await reloadLists(); if (data) { setSel(data.id); setImporting(true); }
  }
  async function removeList() {
    if (!current || !confirm(`Excluir a lista "${current.name}" e todos os contatos dela?`)) return;
    await sb().from("lists").delete().eq("id", current.id); setSel(null); reloadLists();
  }

  return (
    <>
      <PageHeader title="Listas de contatos" subtitle="Os contatos que os agentes vão chamar. O estágio de cada um é atualizado sozinho conforme a conversa."
        action={<button className="btn-primary" onClick={() => setNewList({ name: "", client_id: "" })}>+ Nova lista</button>} />

      {lists.length === 0 ? (
        <Empty icon="📋" title="Nenhuma lista ainda" text="Crie uma lista e cole os contatos (nome e telefone) ou envie um arquivo CSV."
          action={<button className="btn-primary" onClick={() => setNewList({ name: "", client_id: "" })}>Criar lista</button>} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <div className="space-y-1">
            {lists.map((l: any) => (
              <button key={l.id} onClick={() => setSel(l.id)}
                className={`w-full rounded-xl px-3 py-2.5 text-left transition ${sel === l.id ? "bg-white shadow-sm ring-1 ring-slate-200" : "hover:bg-white/60"}`}>
                <div className="text-sm font-medium text-slate-800">{l.name}</div>
                <div className="text-xs text-slate-500">{l.contacts?.[0]?.count ?? 0} contatos{l.clients?.name ? ` · ${l.clients.name}` : ""}</div>
              </button>
            ))}
          </div>
          {current && <ListDetail key={current.id} list={current} onImport={() => setImporting(true)} onDelete={removeList} onChange={reloadLists} />}
        </div>
      )}

      <Modal open={!!newList} onClose={() => setNewList(null)} title="Nova lista">
        {newList && (
          <div className="space-y-3">
            <Field label="Nome da lista"><input className="input" autoFocus value={newList.name} onChange={(e) => setNewList({ ...newList, name: e.target.value })} placeholder="Ex.: Leads consórcio – novembro" /></Field>
            <Field label="Cliente">
              <select className="input" value={newList.client_id} onChange={(e) => setNewList({ ...newList, client_id: e.target.value })}>
                <option value="">— sem cliente —</option>
                {clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <div className="flex justify-end gap-2 pt-2"><button className="btn-ghost" onClick={() => setNewList(null)}>Cancelar</button><button className="btn-primary" disabled={!newList.name} onClick={createList}>Criar e importar contatos</button></div>
          </div>
        )}
      </Modal>

      {importing && current && <ImportModal list={current} onClose={() => { setImporting(false); reloadLists(); }} />}
    </>
  );
}

function ListDetail({ list, onImport, onDelete, onChange }: { list: any; onImport: () => void; onDelete: () => void; onChange: () => void }) {
  const [stage, setStage] = useState<string>("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  async function load() {
    let query = sb().from("contacts").select("*").eq("list_id", list.id).order("created_at").limit(500);
    if (stage) query = query.eq("stage", stage);
    if (q) query = query.or(`name.ilike.%${q}%,phone.ilike.%${q.replace(/\D/g, "") || q}%`);
    const { data } = await query; setRows(data ?? []);
    const c: Record<string, number> = {};
    await Promise.all(Object.keys(STAGES).map(async (s) => {
      const { count } = await sb().from("contacts").select("id", { count: "exact", head: true }).eq("list_id", list.id).eq("stage", s);
      c[s] = count ?? 0;
    }));
    setCounts(c);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [stage, q, list.id, list.contacts?.[0]?.count]);

  async function setContactStage(c: any, s: string) {
    await sb().from("contacts").update({ stage: s, opt_out: s === "optout", recontact_at: s === "novo" ? null : c.recontact_at, attempts: s === "novo" ? 0 : c.attempts }).eq("id", c.id); load();
  }
  async function del(c: any) { await sb().from("contacts").delete().eq("id", c.id); load(); onChange(); }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div className="font-semibold text-ink">{list.name}</div>
        <div className="flex gap-2"><button className="btn-danger px-3 py-1.5" onClick={onDelete}>Excluir lista</button><button className="btn-primary px-3 py-1.5" onClick={onImport}>+ Importar contatos</button></div>
      </div>
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-3">
        <button className={`badge ${!stage ? "bg-ink text-white" : "bg-slate-100 text-slate-600"}`} onClick={() => setStage("")}>Todos</button>
        {Object.entries(STAGES).map(([k, v]) => (
          <button key={k} className={`badge ${stage === k ? "bg-ink text-white" : v.cls}`} onClick={() => setStage(k)}>{v.label} · {counts[k] ?? 0}</button>
        ))}
        <input className="input ml-auto w-48 py-1 text-xs" placeholder="Buscar nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-[60vh] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="px-4 py-2 font-medium">Nome</th><th className="px-4 py-2 font-medium">Telefone</th><th className="px-4 py-2 font-medium">Estágio</th><th className="px-4 py-2 font-medium">Tentativas</th><th className="px-4 py-2 font-medium">Próximo contato</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Nenhum contato aqui.</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-2"><div className="font-medium text-slate-800">{c.name || "—"}</div>{c.notes && <div className="text-xs text-slate-400">{c.notes}</div>}</td>
                <td className="px-4 py-2 text-slate-600">{formatPhone(c.phone)}</td>
                <td className="px-4 py-2"><StageBadge stage={c.stage} /></td>
                <td className="px-4 py-2 text-slate-500">{c.attempts}</td>
                <td className="px-4 py-2 text-xs text-slate-500">{c.recontact_at && !c.opt_out ? new Date(c.recontact_at).toLocaleDateString("pt-BR") : c.last_contacted_at ? `contatado ${timeAgo(c.last_contacted_at)}` : "—"}</td>
                <td className="px-4 py-2 text-right">
                  <select className="rounded-lg border border-slate-200 bg-white px-1 py-0.5 text-xs text-slate-500" value="" onChange={(e) => e.target.value === "_del" ? del(c) : setContactStage(c, e.target.value)}>
                    <option value="">Ações…</option>
                    <option value="novo">Reiniciar (novo)</option>
                    <option value="interessado">Marcar interessado</option>
                    <option value="optout">Não contatar mais</option>
                    <option value="_del">Excluir contato</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ImportModal({ list, onClose }: { list: any; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const parsed = parseContacts(text);

  async function save() {
    setBusy(true);
    const owner = await userId();
    let ok = 0;
    for (let i = 0; i < parsed.length; i += 500) {
      const chunk = parsed.slice(i, i + 500).map((c) => ({ ...c, list_id: list.id, owner_id: owner }));
      const { data } = await sb().from("contacts").upsert(chunk, { onConflict: "list_id,phone", ignoreDuplicates: true }).select("id");
      ok += data?.length ?? 0;
    }
    setBusy(false); setMsg(`${ok} contato(s) novo(s) importado(s).`); setText("");
  }

  return (
    <Modal open onClose={onClose} title={`Importar para · ${list.name}`} wide>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">Cole uma linha por contato: <code className="rounded bg-slate-100 px-1">Nome; telefone; observação</code>. Também aceita vírgula ou tabulação (dá para copiar direto do Excel ou Google Sheets).</p>
        <textarea className="input min-h-56 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Maria Souza; (11) 98765-4321; quer carro\nJoão Lima; 21987654321"} />
        <div className="flex items-center justify-between">
          <label className="btn-outline cursor-pointer px-3 py-1.5 text-xs">📎 Abrir CSV / TXT
            <input type="file" accept=".csv,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
          </label>
          <span className="text-sm text-slate-500">{parsed.length} contato(s) válido(s) encontrado(s)</span>
        </div>
        {parsed.length > 0 && (
          <div className="max-h-32 overflow-y-auto rounded-xl bg-slate-50 p-2 text-xs text-slate-600">
            {parsed.slice(0, 8).map((c) => <div key={c.phone}>{c.name || "(sem nome)"} — {formatPhone(c.phone)}</div>)}
            {parsed.length > 8 && <div className="text-slate-400">… e mais {parsed.length - 8}</div>}
          </div>
        )}
        {msg && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</p>}
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Fechar</button><button className="btn-primary" disabled={!parsed.length || busy} onClick={save}>{busy ? "Importando…" : `Importar ${parsed.length}`}</button></div>
      </div>
    </Modal>
  );
}
