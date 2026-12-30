"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { useRows } from "@/lib/useData";
import { api, Empty, Field, Modal, PageHeader, StatusDot } from "@/components/ui";
import { formatPhone } from "@/lib/phone";
import { TemplatesModal } from "@/components/templates";

const QUALITY: Record<string, [string, string]> = {
  GREEN: ["bg-emerald-50 text-emerald-700", "Qualidade alta"],
  YELLOW: ["bg-amber-50 text-amber-700", "Qualidade média"],
  RED: ["bg-red-50 text-red-700", "Qualidade baixa"],
};

export default function Numeros() {
  const [rows, reload] = useRows("instances", "*, clients(name), agents(name,segment)", { asc: true });
  const [clients] = useRows("clients", "id,name");
  const [agents] = useRows("agents", "id,name,segment,client_id");
  const [creating, setCreating] = useState<any>(null);
  const [linkFor, setLinkFor] = useState<any>(null);
  const [tplFor, setTplFor] = useState<any>(null);

  useEffect(() => {
    const ch = sb().channel("inst").on("postgres_changes", { event: "*", schema: "public", table: "instances" }, () => reload()).subscribe();
    return () => { sb().removeChannel(ch); };
  }, [reload]);

  // atualiza estado/qualidade no Kapso ao abrir a tela
  useEffect(() => {
    rows.filter((i: any) => i.external_id).forEach((i: any) => api(`/api/instances/${i.id}`).catch(() => {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length]);

  async function update(id: string, patch: any) { await sb().from("instances").update(patch).eq("id", id); reload(); }
  async function remove(i: any) {
    if (!confirm(`Remover ${i.name} do painel? O histórico de conversas desse número também será apagado. (No Kapso o número continua conectado.)`)) return;
    await api(`/api/instances/${i.id}`, undefined, "DELETE").catch((e) => alert(e.message)); reload();
  }

  return (
    <>
      <PageHeader title="Números" subtitle="Conecte o seu número ou o dos clientes pela API oficial do WhatsApp (Kapso) e escolha qual agente atende em cada um."
        action={<button className="btn-primary" onClick={() => setCreating({ name: "", client_id: "", agent_id: "", mode: "setup" })}>+ Conectar número</button>} />

      {rows.length === 0 ? (
        <Empty icon="📱" title="Nenhum número conectado" text="Gere um link de conexão (você ou seu cliente entra com o Facebook e conecta o WhatsApp Business) ou importe um número que já está no seu Kapso."
          action={<button className="btn-primary" onClick={() => setCreating({ name: "", client_id: "", agent_id: "", mode: "setup" })}>Conectar número</button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((i: any) => (
            <div key={i.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`grid h-11 w-11 place-items-center rounded-2xl text-xl ${i.status === "conectado" ? "bg-brand-50" : "bg-slate-100"}`}>📱</span>
                  <div>
                    <div className="font-semibold text-ink">{i.name}</div>
                    <div className="text-sm text-slate-500">{i.phone ? formatPhone(i.phone) : "Aguardando conexão"}</div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusDot status={i.status} />
                  {i.quality_rating && QUALITY[i.quality_rating] && <span className={`badge ${QUALITY[i.quality_rating][0]}`}>{QUALITY[i.quality_rating][1]}</span>}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <Field label="Cliente">
                  <select className="input" value={i.client_id ?? ""} onChange={(e) => update(i.id, { client_id: e.target.value || null })}>
                    <option value="">— sem cliente —</option>
                    {clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Agente que atende">
                  <select className="input" value={i.agent_id ?? ""} onChange={(e) => update(i.id, { agent_id: e.target.value || null })}>
                    <option value="">— nenhum —</option>
                    {agents.map((a: any) => <option key={a.id} value={a.id}>{a.name}{a.segment ? ` · ${a.segment}` : ""}</option>)}
                  </select>
                </Field>
              </div>

              <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" className="accent-brand-600" checked={i.auto_reply} onChange={(e) => update(i.id, { auto_reply: e.target.checked })} />
                IA responde automaticamente neste número
              </label>

              <div className="mt-4 flex flex-wrap justify-end gap-1 border-t border-slate-100 pt-3">
                <button className="btn-danger px-3 py-1.5" onClick={() => remove(i)}>Remover</button>
                {i.external_id
                  ? <button className="btn-outline px-3 py-1.5" onClick={() => setTplFor(i)}>Modelos de mensagem</button>
                  : <button className="btn-primary px-3 py-1.5" onClick={() => setLinkFor(i)}>Link de conexão</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {creating && <CreateModal initial={creating} clients={clients} agents={agents} onClose={() => setCreating(null)}
        onDone={(inst: any) => { setCreating(null); reload(); if (!inst.external_id) setLinkFor(inst); }} />}
      {linkFor && <LinkModal inst={linkFor} onClose={() => { setLinkFor(null); reload(); }} />}
      {tplFor && <TemplatesModal inst={tplFor} onClose={() => setTplFor(null)} />}
    </>
  );
}

function CreateModal({ initial, clients, agents, onClose, onDone }: any) {
  const [f, setF] = useState<any>(initial);
  const [nums, setNums] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (f.mode === "existing" && nums === null)
      api("/api/kapso/numbers").then((d) => setNums(d.numbers)).catch((e) => { setErr(e.message); setNums([]); });
  }, [f.mode, nums]);

  async function create() {
    setErr(""); setBusy(true);
    try { const d = await api("/api/instances", f); onDone({ ...d.instance, setup_link_url: d.setup_link_url ?? d.instance.setup_link_url }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title="Conectar número">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 text-sm">
          {[["setup", "🔗 Novo número"], ["existing", "📥 Já está no Kapso"]].map(([k, l]) => (
            <button key={k} className={`rounded-xl px-3 py-2 ${f.mode === k ? "bg-white font-medium shadow-sm" : "text-slate-500"}`} onClick={() => setF({ ...f, mode: k })}>{l}</button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          {f.mode === "setup"
            ? "Vamos gerar um link. Quem abrir entra com o Facebook e conecta o WhatsApp Business. Pode ser você ou o seu cliente: no modo coexistência ele continua usando o app no celular."
            : "Escolha um número que você já conectou no painel do Kapso."}
        </p>
        <Field label="Nome para identificar" hint="Ex.: Consórcio – Vendedor 1"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        {f.mode === "existing" && (
          <Field label="Número do Kapso">
            <select className="input" value={f.phone_number_id ?? ""} onChange={(e) => {
              const n = nums?.find((x) => x.phone_number_id === e.target.value);
              setF({ ...f, phone_number_id: e.target.value, name: f.name || n?.name || n?.verified_name || "" });
            }}>
              <option value="">{nums === null ? "Carregando…" : nums.length ? "Escolha…" : "Nenhum número no Kapso"}</option>
              {nums?.map((n) => <option key={n.phone_number_id} value={n.phone_number_id} disabled={!!n.in_panel}>{n.display_phone_number} · {n.verified_name || n.name || ""}{n.in_panel ? ` (já no painel: ${n.in_panel})` : ""}</option>)}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cliente">
            <select className="input" value={f.client_id} onChange={(e) => setF({ ...f, client_id: e.target.value })}>
              <option value="">— sem cliente —</option>
              {clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Agente que vai atender">
            <select className="input" value={f.agent_id} onChange={(e) => setF({ ...f, agent_id: e.target.value })}>
              <option value="">— escolher depois —</option>
              {agents.filter((a: any) => !f.client_id || !a.client_id || a.client_id === f.client_id)
                .map((a: any) => <option key={a.id} value={a.id}>{a.name}{a.segment ? ` · ${a.segment}` : ""}</option>)}
            </select>
          </Field>
        </div>
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={!f.name || busy || (f.mode === "existing" && !f.phone_number_id)} onClick={create}>
            {busy ? "Aguarde…" : f.mode === "setup" ? "Gerar link de conexão" : "Adicionar ao painel"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function LinkModal({ inst, onClose }: { inst: any; onClose: () => void }) {
  const [url, setUrl] = useState<string>(inst.setup_link_url ?? "");
  const [state, setState] = useState(inst.status);
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) api(`/api/instances/${inst.id}`, { action: "new-link" }).then((d) => setUrl(d.setup_link_url)).catch((e) => setErr(e.message));
    let alive = true;
    async function poll() {
      try {
        const d = await api(`/api/instances/${inst.id}`);
        if (!alive) return;
        if (d.instance?.external_id) { setState("conectado"); setPhone(d.instance.phone ?? ""); return; }
      } catch {}
      if (alive) setTimeout(poll, 6000);
    }
    poll();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst.id]);

  const msg = `Olá! Para ativarmos o atendimento automático no seu WhatsApp, abra este link e entre com o Facebook da empresa (leva uns 5 minutos): ${url}`;

  return (
    <Modal open onClose={onClose} title={`Conectar · ${inst.name}`}>
      {state === "conectado" ? (
        <div className="py-6 text-center">
          <div className="text-5xl">✅</div>
          <p className="mt-3 font-semibold text-ink">Número conectado!</p>
          <p className="text-sm text-slate-500">{formatPhone(phone)}</p>
          <button className="btn-primary mt-5" onClick={onClose}>Concluir</button>
        </div>
      ) : (
        <div className="space-y-4">
          <ol className="space-y-1.5 text-sm text-slate-600">
            <li>1. Abra o link (ou mande para o seu cliente)</li>
            <li>2. Entre com o <b>Facebook</b> da empresa e escolha o WhatsApp Business</li>
            <li>3. Escolha <b>coexistência</b> para continuar usando o app no celular, ou <b>dedicado</b> para usar só pela API</li>
            <li>4. Esta tela muda sozinha quando o número conectar</li>
          </ol>
          <div className="flex gap-2">
            <input className="input font-mono text-xs" readOnly value={url || "Gerando link…"} onFocus={(e) => e.target.select()} />
            <a className={`btn-primary shrink-0 ${!url ? "pointer-events-none opacity-50" : ""}`} href={url} target="_blank" rel="noreferrer">Abrir</a>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline px-3 py-1.5 text-xs" disabled={!url} onClick={() => { navigator.clipboard.writeText(msg); setCopied(true); }}>{copied ? "✓ Copiado" : "📋 Copiar mensagem para o cliente"}</button>
            <a className="btn-outline px-3 py-1.5 text-xs" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>
            <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => { setUrl(""); api(`/api/instances/${inst.id}`, { action: "new-link" }).then((d) => setUrl(d.setup_link_url)).catch((e) => setErr(e.message)); }}>Gerar novo link</button>
          </div>
          <p className="flex items-center gap-2 text-xs text-slate-400"><span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" /> Aguardando a conexão… O link vale por 30 dias.</p>
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{err}</p>}
        </div>
      )}
    </Modal>
  );
}
