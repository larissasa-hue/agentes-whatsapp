"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";

const NAV = [
  { href: "/", label: "Início", icon: "◎" },
  { href: "/conversas", label: "Conversas", icon: "💬", live: true },
  { href: "/clientes", label: "Clientes", icon: "🏢" },
  { href: "/numeros", label: "Números", icon: "📱" },
  { href: "/agentes", label: "Agentes", icon: "🧠" },
  { href: "/listas", label: "Listas", icon: "📋" },
  { href: "/campanhas", label: "Campanhas", icon: "🚀" },
];

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    sb().auth.getUser().then(({ data }: any) => setEmail(data.user?.email ?? ""));
    const count = () =>
      sb().from("conversations").select("id", { count: "exact", head: true }).eq("status", "precisa_humano")
        .then(({ count }: any) => setPending(count ?? 0));
    count();
    const ch = sb().channel("nav-badge").on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, count).subscribe();
    return () => { sb().removeChannel(ch); };
  }, []);
  useEffect(() => setOpen(false), [path]);

  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center gap-2 px-5 py-5 font-semibold text-ink">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-600 text-white">✦</span> Agentes WhatsApp
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${active(n.href) ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50"}`}>
              <span className="w-5 text-center">{n.icon}</span>
              <span className="flex-1">{n.label}</span>
              {n.live && pending > 0 && <span className="badge bg-red-500 text-white">{pending}</span>}
            </Link>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-4 text-xs text-slate-500">
          <div className="truncate">{email}</div>
          <button className="mt-1 text-slate-400 hover:text-red-600" onClick={async () => { await sb().auth.signOut(); location.href = "/login"; }}>Sair</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <main className="flex-1 overflow-y-auto">
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button className="btn-ghost px-2" onClick={() => setOpen(true)}>☰</button>
          <span className="font-semibold">Agentes WhatsApp</span>
        </div>
        {path.startsWith("/conversas") ? children : <div className="mx-auto max-w-6xl p-5 lg:p-8">{children}</div>}
      </main>
    </div>
  );
}
