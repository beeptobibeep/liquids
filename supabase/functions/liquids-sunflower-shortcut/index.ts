// Liquids v0 - iOS-Shortcut "Sunflower" (Trinken + Bruehen)
// Tee ist v0 fest auf Sunflower verdrahtet - ein evtl. mitgeschicktes
// item_name wird bewusst ignoriert, damit der Shortcut nie ungeprueft
// andere Inventory-Items schreiben kann.
//
// Deploy:  supabase functions deploy liquids-sunflower-shortcut
// Secrets: supabase secrets set --env-file supabase/functions/liquids-sunflower-shortcut/.env
// (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY setzt Supabase automatisch.)

import { createClient } from "npm:@supabase/supabase-js@2";

const TEA_NAME = "Sunflower";
const DRINK_VOLUME_ML = 250;
const BREW_DURATION_SECONDS = 210;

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

// Entspricht 1:1 calcLooseTeaCost() aus src/db/db.ts, hier dupliziert
// weil die Edge Function (Deno) nicht auf den Browser-Code zugreifen kann.
function calcLooseTeaCost(
  item: { gramm_pro_liter: number | null; preis_pro_100g: number | null },
  volumeMl: number
): number {
  if (!item.gramm_pro_liter || !item.preis_pro_100g) return 0;
  const g = item.gramm_pro_liter * (volumeMl / 1000);
  return Math.round(g * (item.preis_pro_100g / 100) * 10000) / 10000;
}

interface InventoryRow {
  id: string;
  kind: string | null;
  color: string | null;
  gramm_pro_liter: number | null;
  preis_pro_100g: number | null;
}

async function resolveSunflower(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  userId: string
): Promise<InventoryRow | null> {
  const { data } = await supabase
    .from("inventory")
    .select("id, kind, color, gramm_pro_liter, preis_pro_100g")
    .eq("user_id", userId)
    .ilike("name", TEA_NAME)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  return data ?? null;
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
  // Trinken: normaler Getraenke-Log-Eintrag, 250ml, kein Timer.
  // Selbe Struktur wie ein manuell in der App geloggtes DrinkEvent
  // (siehe createDrinkEvent in src/db/repository.ts) - stock_adjustment_mode
  // bleibt "none", genau wie beim manuellen Trinken ohne Brew-Batch.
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
      source_type: "ios_shortcut",
      stock_adjustment_mode: "none",
      brew_batch_id: null,
      note: "iOS Shortcut - Sunflower",
    };

    const { error } = await supabase.from("drink_events").insert(row);
    if (error) return json({ ok: false, message: "DB-Fehler: " + error.message }, 500);

    return json(
      { ok: true, id: row.id, tea_name: TEA_NAME, volume_ml: DRINK_VOLUME_ML, logged_at: row.time },
      201
    );
  }

  // ---------------------------------------------------------------
  // Bruehen: startet SOFORT (keine Planung fuer spaeter). Genutzt wird
  // prepared_brews mit status "brewing" (v0.16.0-Migration erweitert den
  // bestehenden CHECK um diesen Wert). "brewing" != "prepared": Dashboard.tsx
  // filtert seine "geplante Bruehungen"-Liste weiterhin explizit auf
  // status === "prepared", Shortcut-Bruehungen tauchen dort also NICHT auf.
  // Der Nutzer bestaetigt/finalisiert wie gewohnt spaeter in der App.
  // ---------------------------------------------------------------
  const amount = typeof body.amount_g === "number" ? body.amount_g : Number(body.amount_g);
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 100) {
    return json({ ok: false, message: "amount_g muss > 0 und < 100 sein." }, 400);
  }

  const parsedStartedAt = typeof body.started_at === "string" ? new Date(body.started_at) : null;
  const startedAt = parsedStartedAt && !isNaN(parsedStartedAt.getTime()) ? parsedStartedAt : now;
  const dueAt = new Date(startedAt.getTime() + BREW_DURATION_SECONDS * 1000);

  const pad = (n: number) => String(n).padStart(2, "0");
  const plannedForDate = `${startedAt.getFullYear()}-${pad(startedAt.getMonth() + 1)}-${pad(startedAt.getDate())}`;
  const plannedForTime = `${pad(startedAt.getHours())}:${pad(startedAt.getMinutes())}`;

  const row = {
    id: makeId("PB"),
    user_id: userId,
    inventory_item_id: inv?.id ?? null,
    name_snapshot: TEA_NAME,
    kind_snapshot: inv?.kind ?? "loose_tea",
    color_snapshot: inv?.color ?? "#5B8BD9",
    tea_amount_g: amount,
    volume_ml: 0,
    prepared_at: startedAt.toISOString(),
    planned_for_date: plannedForDate,
    planned_for_time: plannedForTime,
    status: "brewing",
    due_at: dueAt.toISOString(),
    duration_seconds: BREW_DURATION_SECONDS,
    source: "ios_shortcut",
    note: "iOS Shortcut - sofort gestartet, Ziehzeit 210s",
  };

  const { error } = await supabase.from("prepared_brews").insert(row);
  if (error) return json({ ok: false, message: "DB-Fehler: " + error.message }, 500);

  return json(
    {
      ok: true,
      id: row.id,
      tea_name: TEA_NAME,
      amount_g: amount,
      duration_seconds: BREW_DURATION_SECONDS,
      started_at: row.prepared_at,
      due_at: row.due_at,
    },
    201
  );
});
