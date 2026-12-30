"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "./supabase/browser";

/** Carrega uma tabela (com RLS) e devolve [linhas, recarregar, carregando]. */
export function useRows<T = any>(table: string, select = "*", opts: { order?: string; asc?: boolean; filter?: [string, any][] } = {}) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify([table, select, opts]);
  const load = useCallback(async () => {
    let q: any = sb().from(table).select(select);
    for (const [col, val] of opts.filter ?? []) q = q.eq(col, val);
    q = q.order(opts.order ?? "created_at", { ascending: opts.asc ?? false });
    const { data } = await q;
    setRows((data as T[]) ?? []);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { load(); }, [load]);
  return [rows, load, loading] as const;
}

export async function userId() {
  const { data } = await sb().auth.getUser();
  return data.user?.id;
}
