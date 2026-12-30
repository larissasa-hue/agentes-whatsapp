"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [canSignup, setCanSignup] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/signup").then((r) => r.json()).then((d) => {
      setCanSignup(!!d.open);
      if (d.open) setMode("signup");
    }).catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (mode === "signup") {
        const r = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
      }
      const { error } = await sb().auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : error.message);
      window.location.href = "/";
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2 text-lg font-semibold"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500">✦</span> Agentes WhatsApp</div>
        <div>
          <h2 className="text-4xl font-semibold leading-tight">Seus agentes de IA conversando<br />com cada lista, no número certo.</h2>
          <p className="mt-4 max-w-md text-slate-300">Conecte números, ensine cada agente sobre o segmento do cliente e acompanhe todas as conversas em tempo real.</p>
        </div>
        <div className="flex gap-6 text-sm text-slate-400"><span>💬 Conversas ao vivo</span><span>🧠 Agente por segmento</span><span>🛡️ Envio seguro</span></div>
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">{mode === "signup" ? "Criar conta de administrador" : "Entrar no painel"}</h1>
            <p className="mt-1 text-sm text-slate-500">{mode === "signup" ? "Primeiro acesso: esta será a conta dona do painel." : "Use seu e-mail e senha."}</p>
          </div>
          <input className="input" type="email" placeholder="seu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className="input" type="password" placeholder="Senha (mín. 8 caracteres)" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}
          <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? "Aguarde…" : mode === "signup" ? "Criar conta e entrar" : "Entrar"}</button>
          {canSignup && (
            <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
              {mode === "login" ? "Primeiro acesso? Criar conta" : "Já tenho conta"}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
