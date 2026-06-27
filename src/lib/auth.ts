// Auth & Kontonamen.
import { useEffect, useState } from "react";
import { supabase, supabaseEnabled } from "./supabase";

const LOCAL_NAME_KEY = "liquids_local_name";

export function getLocalName(): string {
  try { return localStorage.getItem(LOCAL_NAME_KEY) ?? ""; } catch { return ""; }
}

export function setLocalName(name: string): void {
  try { localStorage.setItem(LOCAL_NAME_KEY, name.trim()); } catch { /* unkritisch */ }
  window.dispatchEvent(new Event("liquids-localname"));
}

export interface CurrentUser {
  supabaseEnabled: boolean;
  loggedIn: boolean;
  userId: string;
  email: string | null;
  localName: string;
  displayName: string;
  loading: boolean;
}

export function useCurrentUser(): CurrentUser {
  const [email, setEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string>("local");
  const [localName, setLocalNameState] = useState<string>(getLocalName());
  const [loading, setLoading] = useState<boolean>(supabaseEnabled);

  useEffect(() => {
    const onName = () => setLocalNameState(getLocalName());
    window.addEventListener("liquids-localname", onName);
    return () => window.removeEventListener("liquids-localname", onName);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      setEmail(u?.email ?? null);
      setUserId(u?.id ?? "local");
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      setEmail(u?.email ?? null);
      setUserId(u?.id ?? "local");
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loggedIn = email !== null;
  return {
    supabaseEnabled,
    loggedIn,
    userId,
    email,
    localName,
    displayName: loggedIn ? (email as string) : localName || "Lokal",
    loading
  };
}

function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export async function signUp(email: string, password: string): Promise<string | null> {
  if (!supabase) return "Cloud ist nicht konfiguriert.";
  if (!isValidEmail(email)) return "Bitte eine gueltige E-Mail-Adresse angeben.";
  if (password.length < 6) return "Das Passwort muss mindestens 6 Zeichen haben.";
  const { error } = await supabase.auth.signUp({ email: email.trim(), password });
  return error ? error.message : null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return "Cloud ist nicht konfiguriert.";
  if (!isValidEmail(email)) return "Bitte eine gueltige E-Mail-Adresse angeben.";
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  if (/confirm/i.test(error.message)) {
    return "E-Mail noch nicht bestaetigt. Bestaetigung in Supabase deaktivieren oder Link anklicken.";
  }
  return error.message;
}

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
}
