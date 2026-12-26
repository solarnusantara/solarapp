// Fixes for what passes a limit, each tried by computing the whole study again with it.
import { IEC_AC_CABLES, type ElectricalDesignConfig } from "../../electricalEngine";
import { num } from "../format";
import type { SiteData } from "../siteData";
import { V_MAX_PCT, V_MIN_PCT } from "./limits";
import { TRAFO_KVA } from "./network";
import { study, type Study, type StudyInput } from "./study";
import { atMost } from "./verdict";

export interface Suggestion { id: string; problem: string; fix: string; proof: string; apply?: { electrical?: Partial<ElectricalDesignConfig>; site?: Partial<SiteData> } }

export interface Worst { vMax: number; vMin: number; cable: number; trafo: number; busbar: number }
export function worst(s: Study): Worst {
  const w: Worst = { vMax: 0, vMin: Infinity, cable: 0, trafo: 0, busbar: 0 };
  for (const c of s.cases) if (c.flow) for (const n of s.net.nodes) {
    // Under an export limit is the answer to a case, not a case of its own for the voltage.
    const b = c.flow.buses.get(n.id)!;
    if (c.id !== "siang" || !s.cases.some((x) => x.id === "ekspor")) w.vMax = Math.max(w.vMax, b.vPct);
    w.vMin = Math.min(w.vMin, b.vPct);
    if (n.feed?.kind === "cable") w.cable = Math.max(w.cable, b.loadingPct ?? 0);
    if (n.feed?.kind === "trafo") w.trafo = Math.max(w.trafo, b.loadingPct ?? 0);
    w.busbar = Math.max(w.busbar, b.busbarPct ?? 0);
  }
  return w;
}

const PF = [0.98, 0.95, 0.9];

export function suggestions(input: StudyInput, base: Study): Suggestion[] {
  const site = input.site ?? input.design.site, now = worst(base), out: Suggestion[] = [];
  const tried = (o: { site?: Partial<SiteData>; acCableId?: string }) => { const s = study({ ...input, site: { ...site, ...o.site }, acCableId: o.acCableId ?? input.acCableId })!; return { s, w: worst(s) }; };
  const pct = (v: number) => `${num(v, 1)} %`, hasTrafo = base.net.nodes.some((n) => n.feed?.kind === "trafo"), tap = site.trafoTapPct ?? 0;
  const feederOver = base.net.nodes.some((n) => n.kind === "inverter" && base.cases.some((c) => (c.flow?.buses.get(n.id)?.loadingPct ?? 0) > 100));
  const high = now.vMax > V_MAX_PCT, low = now.vMin < V_MIN_PCT && now.vMin > 0;

  if (high || feederOver) {
    const problem = feederOver ? "Kabel inverter melebihi kemampuannya" : `Tegangan naik sampai ${pct(now.vMax)}, batasnya ${V_MAX_PCT} %`;
    // Next sizes of the same metal, the first one that settles it.
    const bigger = IEC_AC_CABLES.filter((c) => c.material === base.net.cable.material && c.sizeMm2 > base.net.cable.sizeMm2);
    for (const c of bigger) {
      const { s, w } = tried({ acCableId: c.id });
      const stillOver = s.net.nodes.some((n) => n.kind === "inverter" && s.cases.some((x) => (x.flow?.buses.get(n.id)?.loadingPct ?? 0) > 100));
      if (stillOver || (high && w.vMax > V_MAX_PCT)) continue;
      out.push({ id: "cable", problem, fix: `Kabel inverter ${c.label}`, proof: feederOver ? `Beban kabel terbesar ${pct(now.cable)} menjadi ${pct(w.cable)}` : `Tegangan tertinggi ${pct(now.vMax)} menjadi ${pct(w.vMax)}`, apply: { electrical: { acCableId: c.id } } });
      break;
    }
  }
  if ((high || low) && hasTrafo) for (const step of high ? [-2.5, -5] : [2.5, 5]) {
    const t = tap + step, { w } = tried({ site: { trafoTapPct: t } });
    if (w.vMax > V_MAX_PCT + 1e-9 || w.vMin < V_MIN_PCT - 1e-9) continue;
    out.push({ id: "tap", problem: high ? `Tegangan naik sampai ${pct(now.vMax)}` : `Tegangan turun sampai ${pct(now.vMin)}`, fix: `Tap trafo ${t > 0 ? "+" : ""}${num(t, 1)} %`, proof: `Tegangan antara ${pct(w.vMin)} dan ${pct(w.vMax)}`, apply: { site: { trafoTapPct: t } } });
    break;
  }
  if (high) for (const pf of PF) {
    if (pf >= (site.invPf ?? 1) && site.invPfMode?.startsWith("Menyerap")) continue;
    const change = { invPf: pf, invPfMode: "Menyerap daya reaktif" }, { w } = tried({ site: change });
    if (w.vMax > V_MAX_PCT) continue;
    out.push({ id: "pf", problem: `Tegangan naik sampai ${pct(now.vMax)}`, fix: `Setel inverter cos φ ${num(pf, 2)}, menyerap daya reaktif`, proof: `Tegangan tertinggi ${pct(w.vMax)}. Daya aktif sedikit turun kalau arus inverter sudah penuh.`, apply: { site: change } });
    break;
  }
  const noon = base.cases.find((c) => c.id === "siang")?.flow;
  if (high && noon && noon.exchangeKw < 0) {
    let lo = 0, hi = Math.floor(Math.min(-noon.exchangeKw, site.exportKw ?? Infinity)), found = -1;
    for (let i = 0; i < 12 && lo <= hi; i++) { const mid = Math.floor((lo + hi) / 2); if (tried({ site: { exportKw: mid } }).w.vMax <= V_MAX_PCT) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    if (found >= 0 && found !== site.exportKw) out.push({ id: "export", problem: `Tegangan naik sampai ${pct(now.vMax)} saat ekspor`, fix: `Batasi ekspor ${num(found)} kW di inverter`, proof: `Tegangan tertinggi ${pct(tried({ site: { exportKw: found } }).w.vMax)}`, apply: { site: { exportKw: found } } });
  }
  if (now.trafo > 100 && site.trafoKva) {
    const next = TRAFO_KVA.find((k) => k > site.trafoKva! && tried({ site: { trafoKva: k, trafoPkKw: undefined } }).w.trafo <= 100);
    if (next) out.push({ id: "trafo", problem: `Trafo terbebani ${pct(now.trafo)}`, fix: `Trafo paling sedikit ${num(next)} kVA`, proof: `Beban trafo ${pct(tried({ site: { trafoKva: next, trafoPkKw: undefined } }).w.trafo)}. Isi data pelat nama setelah trafonya dipilih.` });
  }
  if (now.busbar > 100) out.push({ id: "busbar", problem: `Busbar terbebani ${pct(now.busbar)}`, fix: "Pindahkan titik sambung PLTS, atau pakai busbar yang lebih besar", proof: "Ulangi hitungan setelah data panel baru diisi." });
  if (base.sc) for (const n of base.net.nodes) {
    const ik = base.sc.get(n.id)?.ik3;
    if (ik && n.icuKa && atMost(ik, n.icuKa) === "gagal") out.push({ id: `icu-${n.id}`, problem: `Icu pemutus ${n.label} ${num(n.icuKa, 1)} kA, arus gangguan ${num(ik, 1)} kA`, fix: `Pemutus dengan Icu paling sedikit ${num(Math.ceil(ik * 10) / 10, 1)} kA`, proof: "Arus gangguan dihitung dari data di atas; pilih kelas Icu berikutnya dari katalog." });
    if (ik && n.icwKa && atMost(ik, n.icwKa) === "gagal") out.push({ id: `icw-${n.id}`, problem: `Ketahanan busbar ${n.label} ${num(n.icwKa, 1)} kA, arus gangguan ${num(ik, 1)} kA`, fix: `Busbar dengan Icw paling sedikit ${num(Math.ceil(ik * 10) / 10, 1)} kA`, proof: "Atau ahli membuktikan pemutus di hulunya membatasi arus itu." });
  }
  const res = base.harm?.resonance;
  if (res && base.harm!.orders.some((o) => Math.abs(o.h - res) <= 1.5)) out.push({ id: "resonance", problem: `Kapasitor bank beresonansi di sekitar orde ${num(res, 1)}`, fix: "Kapasitor dengan reaktor peredam (detuned), atau ubah ukurannya", proof: "Ditentukan ahli dari data kapasitor. Isi ulang ukurannya untuk melihat hasilnya." });
  return out;
}
