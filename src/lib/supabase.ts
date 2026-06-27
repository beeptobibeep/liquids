import { createClient, SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function isPlaceholder(val: string | undefined): boolean {
  if (!val) return true;
  if (val.includes("DEINPROJEKT")) return true;
  if (val === "eyJ...") return true;
  if (/^https?:\/\/(DEIN|YOUR|EXAMPLE|PLACEHOLDER|xxx)/i.test(val)) return true;
  if (val.startsWith("eyJ") && val.split(".").length < 3) return true;
  return false;
}

const isConfigured = !isPlaceholder(url) && !isPlaceholder(anonKey);

export const supabase: SupabaseClient | null =
  isConfigured ? createClient(url!, anonKey!) : null;

export const supabaseEnabled: boolean = supabase !== null;
