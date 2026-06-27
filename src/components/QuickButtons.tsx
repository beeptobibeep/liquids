// QuickButtons v0.15.0 — One-Tap-Shortcuts im Dashboard.
// Gerätelokal, kein Cloud-Sync mehr.
// Tee-Auflösung über inventory (nicht mehr looseTeas/bagTeas).

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, makeId, preisProStueck } from "../db/db";
import { createDrinkEvent, isActive } from "../db/repository";
import { useCurrentUser } from "../lib/auth";
import { fmtMl } from "../lib/format";
import { CATEGORY_ICON, COFFEE_SUB_LABEL, DrinkEvent, InventoryItem, QuickButton } from "../types";
import { looseTeaCost } from "./AddDrinkModal";
import { Icon } from "./Icon";

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function nowLocalNaive(): string {
  const d = new Date();
  return (
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds())
  );
}

type ResolvedButton =
  | { ok: true; label: string; sub: string; color: string; icon: string; build: () => DrinkEvent }
  | { ok: false; label: string; sub: string; color: string; icon: string; build: null };

export function QuickButtons() {
  const { userId } = useCurrentUser();
  const buttons = (useLiveQuery(() => db.quickButtons.orderBy("position").toArray(), []) ?? [])
    .filter((b) => b.state === "active");

  // Inventory-only: alle aktiven Items
  const inventory = (useLiveQuery(() => db.inventory.toArray(), []) ?? []).filter(isActive);
  const settings = useLiveQuery(() => db.settings.get("main"), []);
  const [justAdded, setJustAdded] = useState<string | null>(null);

  if (buttons.length === 0) return null;

  function findInv(id: string | null): InventoryItem | undefined {
    if (!id) return undefined;
    return inventory.find((i) => i.id === id);
  }

  function resolve(qb: QuickButton): ResolvedButton {
    // Loser Tee — aus inventory
    if (qb.source_type === "tea" && qb.item_id && qb.category === "loser_tee") {
      const inv = findInv(qb.item_id);
      if (inv && inv.kind === "loose_tea") {
        const vol = (qb.volume_ml && qb.volume_ml > 0) ? qb.volume_ml : (inv.tassengroesse_ml ?? 250);
        const gpl = inv.gramm_pro_liter ?? 12;
        const p100 = inv.preis_pro_100g ?? 0;
        return {
          ok: true,
          label: qb.custom_label || inv.name,
          sub: fmtMl(vol),
          color: inv.color,
          icon: "leaf",
          build: (): DrinkEvent => ({
            id: makeId("EV"),
            time: nowLocalNaive(),
            category: "loser_tee",
            name: inv.name,
            item_id: inv.id,
            volume_ml: vol,
            cost_eur: looseTeaCost(vol, gpl, p100),
            color: inv.color,
            tea_amount_g: Math.round(gpl * (vol / 1000) * 10) / 10
          })
        };
      }
      return { ok: false, label: qb.custom_label || "Tee fehlt", sub: "Nicht im Vorrat", color: "#5d6d7e", icon: "leaf", build: null };
    }

    // Beuteltee — aus inventory
    if (qb.source_type === "tea" && qb.item_id && qb.category === "beuteltee") {
      const inv = findInv(qb.item_id);
      if (inv && inv.kind === "bag_tea") {
        const vol = (qb.volume_ml && qb.volume_ml > 0) ? qb.volume_ml : (inv.tassengroesse_ml ?? inv.ml_pro_stueck ?? 250);
        return {
          ok: true,
          label: qb.custom_label || inv.name,
          sub: fmtMl(vol),
          color: inv.color,
          icon: "bag",
          build: (): DrinkEvent => ({
            id: makeId("EV"),
            time: nowLocalNaive(),
            category: "beuteltee",
            name: inv.name,
            item_id: inv.id,
            volume_ml: vol,
            cost_eur: preisProStueck(inv),
            color: inv.color
          })
        };
      }
      return { ok: false, label: qb.custom_label || "Tee fehlt", sub: "Nicht im Vorrat", color: "#5d6d7e", icon: "bag", build: null };
    }

    // Inventory-Shortcut (generisch)
    if (qb.source_type === "inventory" && qb.item_id) {
      const inv = findInv(qb.item_id);
      if (inv) {
        const vol = (qb.volume_ml && qb.volume_ml > 0) ? qb.volume_ml : (inv.tassengroesse_ml ?? 250);
        return {
          ok: true,
          label: qb.custom_label || inv.name,
          sub: fmtMl(vol),
          color: inv.color,
          icon: "cup",
          build: (): DrinkEvent => ({
            id: makeId("EV"),
            time: nowLocalNaive(),
            category: "sonstiges",
            name: inv.name,
            item_id: inv.id,
            volume_ml: vol,
            cost_eur: 0,
            color: inv.color
          })
        };
      }
      return { ok: false, label: qb.custom_label || "Fehlt", sub: "Nicht im Vorrat", color: "#5d6d7e", icon: "cup", build: null };
    }

    // Sonstiges
    if (qb.source_type === "sonstiges") {
      const vol = (qb.volume_ml && qb.volume_ml > 0) ? qb.volume_ml : 250;
      const name = qb.custom_label || qb.sonstiges_name || "Sonstiges";
      return {
        ok: true,
        label: name,
        sub: fmtMl(vol),
        color: "#5B8BD9",
        icon: "cup",
        build: (): DrinkEvent => ({
          id: makeId("EV"),
          time: nowLocalNaive(),
          category: "sonstiges",
          name: qb.sonstiges_name || name,
          item_id: null,
          volume_ml: vol,
          cost_eur: 0,
          color: "#5B8BD9"
        })
      };
    }

    // Kaffee
    if (qb.category === "kaffee") {
      const sub = qb.coffee_sub ?? "jura_buero";
      const subLabel = COFFEE_SUB_LABEL[sub];
      const subCfg = settings?.coffee_subs?.[sub];
      const vol = (qb.volume_ml && qb.volume_ml > 0) ? qb.volume_ml : (subCfg?.volume_ml ?? settings?.coffee_volume_ml ?? 155);
      const cost = subCfg?.cost_eur ?? settings?.coffee_cost_eur ?? 0.25;
      const color = subCfg?.color ?? settings?.coffee_color ?? "#8B5E3C";
      const baseName = subCfg?.name ?? settings?.coffee_name ?? "Kaffee";
      const name = qb.custom_label || baseName + " · " + subLabel;
      return {
        ok: true,
        label: qb.custom_label || baseName,
        sub: subLabel + " · " + fmtMl(vol),
        color,
        icon: CATEGORY_ICON["kaffee"],
        build: (): DrinkEvent => ({
          id: makeId("EV"),
          time: nowLocalNaive(),
          category: "kaffee",
          name,
          item_id: null,
          volume_ml: vol,
          cost_eur: cost,
          color
        })
      };
    }

    // Wasser (Fallback)
    const vol = (qb.volume_ml && qb.volume_ml > 0) ? qb.volume_ml : 300;
    return {
      ok: true,
      label: qb.custom_label || "Wasser",
      sub: fmtMl(vol),
      color: "#4aa3df",
      icon: CATEGORY_ICON["wasser"],
      build: (): DrinkEvent => ({
        id: makeId("EV"),
        time: nowLocalNaive(),
        category: "wasser",
        name: "Wasser",
        item_id: null,
        volume_ml: vol,
        cost_eur: 0,
        color: "#4aa3df"
      })
    };
  }

  async function fire(qb: QuickButton) {
    const r = resolve(qb);
    if (!r.ok || !r.build) return;
    await createDrinkEvent(r.build(), userId);
    setJustAdded(qb.id);
    window.setTimeout(() => setJustAdded(null), 1400);
  }

  return (
    <div className="quick-grid">
      {buttons.map((qb) => {
        const r = resolve(qb);
        const added = justAdded === qb.id;
        return (
          <button
            key={qb.id}
            className={"card quick-tile" + (added ? " quick-added" : "")}
            disabled={!r.ok}
            onClick={() => fire(qb)}
          >
            <span className="entry-icon" style={{ color: r.color, background: r.color + "1f" }}>
              <Icon name={r.icon} size={16} />
            </span>
            <span className="quick-text">
              <strong>{added ? "✓ Eingetragen" : r.label}</strong>
              <small className="muted">{r.sub}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
