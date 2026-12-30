"use client";
import { createBrowserClient } from "@supabase/ssr";
import { PUBLIC_SUPABASE_ANON, PUBLIC_SUPABASE_URL } from "../public-config";

let client: ReturnType<typeof createBrowserClient> | null = null;

export function sb() {
  if (!client) {
    client = createBrowserClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON);
  }
  return client;
}
