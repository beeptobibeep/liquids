// Liquids v0 - iOS-Shortcut "Sunflower" (Trinken + Bruehen)
// Tee ist v0 fest auf Sunflower verdrahtet - ein evtl. mitgeschicktes
// item_name wird bewusst ignoriert, damit der Shortcut nie ungeprueft
// andere Inventory-Items schreiben kann.
//
// Schreibt in die bestehenden Live-Tabellen drink_events / brew_events
// (kein prepared_brews, keine neue Tabelle - siehe Korrektur nach Live-
// Schema-Abgleich: prepared_brews existiert in der echten Supabase-DB
// nicht).
//
// Deploy:  supabase functions deploy liquids-sunflower-shortcut
// Secrets: supabase secrets set --env-file supabase/functions/liquids-sunflower-shortcut/.env
// (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY setzt Supabase automatisch.)

import { createClient } from "npm:@supabase/supabase-js@2";

const TEA_NAME = "Sunflower";
const DRINK_VOLUME_ML = 250;
const BREW_DURATION_SECONDS = 210;
const DEFAULT_BREW_VOLUME_ML = 250; // kein klarer Standard vorhanden - siehe Doku

function makeId(prefix: string): string {
  const d = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  const stamp =
    String(d.getFullYear()) + pad(d.getMonth() + 1) + pad(d.getDate()) +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
  const rand = pad(Math.floor(Math.random() * 1_000_000), 6);
  return `${prefix}-${stamp}${rand}`;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface InventoryRow {
  id: string;
  kind: string | null;
  color: string | null;
  gramm_pro_liter: number | null;
  preis_pro_100g: number | null;
  tassengroesse_ml: number | null;
}

async function resolveSunflower(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  userId: string
): Promise<InventoryRow | null> {
  const { data } = await supabase
    .from("inventory")
    .select("id, kind, color, gramm_pro_liter, preis_pro_100g, tassengroesse_ml")
    .eq("user_id", userId)
    .ilike("name", TEA_NAME)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

// Entspricht 1:1 calcLooseTeaCost() aus src/db/db.ts (fuer Trinken: Kosten aus Volumen).
function calcLooseTeaCost(item: InventoryRow, volumeMl: number): number {
  if (!item.gramm_pro_liter || !item.preis_pro_100g) return 0;
  const g = item.gramm_pro_liter * (volumeMl / 1000);
  return Math.round(g * (item.preis_pro_100g / 100) * 10000) / 10000;
}

// Entspricht 1:1 calcBrewCost() aus src/db/repository.ts (fuer Bruehen: Kosten aus Gramm).
function calcBrewCost(item: InventoryRow, teaAmountG: number): number {
  if (item.kind === "loose_tea" && item.preis_pro_100g) {
    return Math.round(teaAmountG * (item.preis_pro_100g / 100) * 100) / 100;
  }
  return 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ ok: false, message: "Nur POST erlaubt." }, 405);
  }

  const expectedToken = Deno.env.get("LIQUIDS_SHORTCUT_TOKEN");
  const userId = Deno.env.get("LIQUIDS_SHORTCUT_USER_ID");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!expectedToken || !userId || !supabaseUrl || !serviceRoleKey) {
    return json({ ok: false, message: "Server nicht konfiguriert (fehlende Secrets)." }, 500);
  }

  if (req.headers.get("x-liquids-shortcut-token") !== expectedToken) {
    return json({ ok: false, message: "Ungueltiges oder fehlendes Shortcut-Token." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, message: "Ungueltiges JSON." }, 400);
  }

  const action = body.action;
  if (action !== "drink" && action !== "brew") {
    return json({ ok: false, message: "action muss 'drink' oder 'brew' sein." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const inv = await resolveSunflower(supabase, userId);
  const now = new Date();

  // ---------------------------------------------------------------
  // Trinken: normaler Getraenke-Log-Eintrag in drink_events, 250ml,
  // kein Timer.
  //
  // Nur die Basisspalten schreiben, die sicher in der Live-Tabelle
  // existieren. stock_adjustment_mode/source_type/brew_batch_id sind
  // alle in derselben additiven Migration (v0.15.1) hinzugekommen wie
  // die bestaetigt fehlende Spalte brew_batch_id - vermutlich wurde
  // dieser Migrationsteil live nie angewendet, also auch diese beiden
  // NICHT schreiben (gleiche Herkunft, gleiches Risiko). Herkunft steht
  // stattdessen in `note`, wie schon bei brew_events gehandhabt.
  // Kein Bestandsabzug hier (kein stock_adjustment_mode moeglich/noetig
  // fuer v0 - entspricht ohnehin dem Default-Verhalten "none").
  // ---------------------------------------------------------------
  if (action === "drink") {
    const row = {
      id: makeId("EV"),
      user_id: userId,
      time: now.toISOString(),
      category: "loser_tee",
      name: TEA_NAME,
      item_id: inv?.id ?? null,
      volume_ml: DRINK_VOLUME_ML,
      cost_eur: inv ? calcLooseTeaCost(inv, DRINK_VOLUME_ML) : 0,
      color: inv?.color ?? "#5B8BD9",
      note: "ios_shortcut",
    };

    const { error } = await supabase.from("drink_events").insert(row);
    if (error) return json({ ok: false, message: "DB-Fehler: " + error.message }, 500);

    return json(
      { ok: true, id: row.id, tea_name: TEA_NAME, volume_ml: DRINK_VOLUME_ML, logged_at: row.time },
      201
    );
  }

  // ---------------------------------------------------------------
  // Bruehen: schreibt DIREKT in brew_events (nicht prepared_brews - das
  // gibt es in der Live-DB nicht, und fachlich passt es ohnehin nicht:
  // der Shortcut startet die Bruehung sofort, keine Planung fuer spaeter).
  // category ist bei brew_events IMMER "bruehung" (fixer Literal-Typ,
  // siehe Brew in src/types.ts und AddBrewModal.tsx:92) - anders als bei
  // drink_events ist das KEIN DrinkCategory-Wert wie "loser_tee".
  //
  // Zeitpunkt bewusst serverseitig (now()), keine Client-Uebernahme.
  // Kein source-Feld in brew_events -> Herkunft steht in `note`.
  // Kein Bestandsabzug hier (anders als createBrew() im Client) - das
  // wuerde die lokale FIFO-Lot-Logik (inventoryLots) server-seitig
  // duplizieren muessen; bewusst v0-Nichtziel, siehe Doku/Report.
  // sync_status wird bewusst NICHT gesetzt: src/lib/sync.ts entfernt
  // dieses Feld beim Push explizit aus dem Payload, die App setzt es
  // remote also nie selbst - hier also keine eigene Konvention erfinden.
  //
  // Live-Schema-Korrektur: `step_time_text` existiert live NICHT (per
  // echtem Insert-Fehler bestaetigt, obwohl es vorher als vorhanden
  // gemeldet wurde) - komplett entfernt, keine Textrepraesentation der
  // Ziehzeit fuer v0. `steep_time_s = 210` reicht. `water_temp_c` war
  // ein reines Komfortfeld ohne Anforderung aus dem Spec - ebenfalls
  // entfernt statt ungeprueft weiter mitzuschreiben.
  // ---------------------------------------------------------------
  const amount = typeof body.amount_g === "number" ? body.amount_g : Number(body.amount_g);
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 100) {
    return json({ ok: false, message: "amount_g muss > 0 und < 100 sein." }, 400);
  }

  const volumeMl = inv?.tassengroesse_ml ?? DEFAULT_BREW_VOLUME_ML;

  const row = {
    id: makeId("BR"),
    user_id: userId,
    time: now.toISOString(),
    category: "bruehung",
    name: TEA_NAME,
    item_id: inv?.id ?? null,
    volume_ml: volumeMl,
    tea_amount_g: amount,
    steep_time_s: BREW_DURATION_SECONDS,
    cost_eur: inv ? calcBrewCost(inv, amount) : 0,
    color: inv?.color ?? "#5B8BD9",
    note: "ios_shortcut",
  };

  const { error } = await supabase.from("brew_events").insert(row);
  if (error) return json({ ok: false, message: "DB-Fehler: " + error.message }, 500);

  return json(
    {
      ok: true,
      id: row.id,
      tea_name: TEA_NAME,
      amount_g: amount,
      duration_seconds: BREW_DURATION_SECONDS,
      started_at: row.time,
    },
    201
  );
});
