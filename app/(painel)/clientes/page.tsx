"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { useRows, userId } from "@/lib/useData";
import { Empty, Field, Modal, PageHeader } from "@/components/ui";
import { formatPhone } from "@/lib/phone";

const blank = { name: "", segment: "", contact_name: "", contact_phone: "", notes: "" };

export default function Clientes() {
  const [rows, reload] = useRows("clients", "*, instances(id,status), agents(id), lists(id)");
  const [form, setForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { id, instances, agents, lists, created_at, owner_id, ...data } = form;
    if (id) await sb().from("clients").update(data).eq("id", id);
    else await sb().from("clients").insert({ ...data, owner_id: await userId() });
    setBusy(false); setForm(null); reload();
  }
  async function remove(c: any) {
    if (!confirm(`Excluir o cliente "${c.name}"? Os números e agentes continuam existindo, só ficam sem cliente.`)) return;
    await sb().from("clients").delete().eq("id", c.id); reload();
  }

  return (
    <>
      <PageHeader title="Clientes" subtitle="Cada cliente tem seus números, agentes e listas."
        action={<button className="btn-primary" onClick={() => setForm({ ...blank })}>+ Novo cliente</button>} />

      {rows.length === 0 ? (
        <Empty icon="🏢" title="Nenhum cliente ainda" text="Cadastre o primeiro cliente (por exemplo, a empresa de consórcio) para vincular números e agentes a ele."
          action={<button className="btn-primary" onClick={() => setForm({ ...blank, segment: "Consórcio" })}>Cadastrar cliente</button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {rows.map((c: any) => (
            <div key={c.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold text-ink">{c.name}</div>
                  {c.segment && <span className="badge mt-1 bg-brand-50 text-brand-700">{c.segment}</span>}
                </div>
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 font-semibold text-slate-600">{c.name[0]?.toUpperCase()}</span>
              </div>
              {(c.contact_name || c.contact_phone) && (
                <p className="mt-3 text-xs text-slate-500">Responsável: {c.contact_name} {c.contact_phone && `· ${formatPhone(c.contact_phone)}`}</p>
              )}
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 py-2"><div className="font-semibold">{c.instances?.length ?? 0}</div><div className="text-[11px] text-slate-500">números</div></div>
                <div className="rounded-xl bg-slate-50 py-2"><div className="font-semibold">{c.agents?.length ?? 0}</div><div className="text-[11px] text-slate-500">agentes</div></div>
                <div className="rounded-xl bg-slate-50 py-2"><div className="font-semibold">{c.lists?.length ?? 0}</div><div className="text-[11px] text-slate-500">listas</div></div>
              </div>
              <div className="mt-4 flex justify-end gap-1 border-t border-slate-100 pt-3">
                <button className="btn-danger px-3 py-1.5" onClick={() => remove(c)}>Excluir</button>
                <button className="btn-outline px-3 py-1.5" onClick={() => setForm(c)}>Editar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Editar cliente" : "Novo cliente"}>
        {form && (
          <div className="space-y-3">
            <Field label="Nome do cliente / empresa"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Consórcio Prime" /></Field>
            <Field label="Segmento"><input className="input" value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })} placeholder="Consórcio, celulares, imóveis…" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Responsável"><input className="input" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></Field>
              <Field label="Telefone do responsável"><input className="input" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} /></Field>
            </div>
            <Field label="Observações"><textarea className="input min-h-20" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost" onClick={() => setForm(null)}>Cancelar</button>
              <button className="btn-primary" disabled={!form.name || busy} onClick={save}>Salvar</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
