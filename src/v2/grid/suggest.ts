// Fixes for what passes a limit, each tried by computing the whole study again with it.
import { IEC_AC_CABLES, type ElectricalDesignConfig } from "../../electricalEngine";
import { beside, num } from "../format";
import type { SiteData } from "../siteData";
import { V_MAX_PCT, V_MIN_PCT } from "./limits";
import { TRAFO_KVA } from "./network";
import { study, type Check, type Finding, type Study, type StudyInput } from "./study";

export interface Suggestion { id: string; problem: string; fix: string; proof: string; apply?: { electrical?: Partial<ElectricalDesignConfig>; site?: Partial<SiteData> } }

export interface Worst { vMax: number; vMin: number; cable: number; trafo: number; busbar: number }
/** The hardest of every case; an export limit never hides the case without it. */
export function worst(s: Study): Worst {
  const w: Worst = { vMax: 0, vMin: Infinity, cable: 0, trafo: 0, busbar: 0 };
  for (const c of s.cases) if (c.range) for (const n of s.net.nodes) {
    const r = c.range.get(n.id)!;
    w.vMax = Math.max(w.vMax, r.vMax); w.vMin = Math.min(w.vMin, r.vMin);
    if (n.feed?.kind === "cable") w.cable = Math.max(w.cable, r.loadingPct ?? 0);
    if (n.feed?.kind === "trafo") w.trafo = Math.max(w.trafo, r.loadingPct ?? 0);
    w.busbar = Math.max(w.busbar, r.busbarPct ?? 0);
  }
  return w;
}

const PF = [0.98, 0.95, 0.9];
/** A problem is one check at one node in one case. */
const id = (f: Finding) => `${f.node}:${f.check}:${f.when ?? ""}`;

export function suggestions(input: StudyInput, base: Study): Suggestion[] {
  const site = input.site ?? input.design.site, now = worst(base), out: Suggestion[] = [];
  const had = new Set(base.findings.map(id));
  /** The whole study with the change, over every case and check, and what it breaks that was fine before. */
  const tried = (o: { site?: Partial<SiteData>; acCableId?: string }) => { const s = study({ ...input, site: { ...site, ...o.site }, acCableId: o.acCableId ?? input.acCableId })!; const added: Finding[] = s.findings.filter((f) => !had.has(id(f)));
    if ((s.harm?.over ?? 0) > (base.harm?.over ?? 0)) added.push({ node: "harm", check: "cap", bad: true, text: "Harmonisa memburuk" });
    return { s, w: worst(s), added }; };
  /** A fix stands only when nothing of its own kind is left and nothing new is broken. */
  const cures = (t: ReturnType<typeof tried>, ...checks: Check[]) => !t.added.length && !t.s.findings.some((f) => checks.includes(f.check));
  /** What was already past a limit and gets further past it with the change. */
  const excess = (s: Study) => new Map(s.cases.flatMap((c) => [...(c.range ?? [])].flatMap(([node, r]) => ([["Tegangan", r.vMax, r.vMax - V_MAX_PCT], ["Tegangan", r.vMin, V_MIN_PCT - r.vMin], ["Beban", r.loadingPct, (r.loadingPct ?? 0) - 100], ["Beban busbar", r.busbarPct, (r.busbarPct ?? 0) - 100]] as const)
    .flatMap(([what, value, over], i) => (over > 1e-9 ? [[`${node}:${i}:${c.id}`, { over, value: value!, text: `${what} ${s.net.nodes.find((n) => n.id === node)!.label}` }] as const] : [])))));
  const before = excess(base);
  const worse = (s: Study) => {
    const hit = [...excess(s)].flatMap(([k, v]) => { const was = before.get(k); return was && v.over > was.over + 0.05 ? [{ ...v, was: was.value, by: v.over - was.over }] : []; }).sort((a, b) => b.by - a.by)[0];
    return hit ? ` Tapi yang sudah melewati batas memburuk: ${hit.text} ${num(hit.was, 1)} % jadi ${num(hit.value, 1)} %.` : "";
  };
  const pct = (v: number) => `${beside(v, 1, V_MAX_PCT, V_MIN_PCT, 100)} %`, hasTrafo = base.net.nodes.some((n) => n.feed?.kind === "trafo"), tap = site.trafoTapPct ?? 0;
  const inverterOver = (s: Study) => s.findings.some((f) => f.check === "load" && f.node.startsWith("inv-"));
  const inverterMost = (s: Study) => Math.max(0, ...s.cases.flatMap((c) => [...(c.range ?? [])].flatMap(([node, r]) => (node.startsWith("inv-") ? [r.loadingPct ?? 0] : []))));
  const feederOver = inverterOver(base), high = now.vMax > V_MAX_PCT, low = now.vMin < V_MIN_PCT && now.vMin > 0;

  if (high || feederOver) {
    const problem = feederOver ? "Kabel inverter melebihi kemampuannya" : `Tegangan naik sampai ${pct(now.vMax)}, batasnya ${V_MAX_PCT} %`;
    // Next sizes of the same metal, the first one that settles it.
    for (const c of IEC_AC_CABLES.filter((c) => c.material === base.net.cable.material && c.sizeMm2 > base.net.cable.sizeMm2)) {
      const t = tried({ acCableId: c.id });
      if (t.added.length || inverterOver(t.s) || (high && t.w.vMax > V_MAX_PCT)) continue;
      out.push({ id: "cable", problem, fix: `Kabel inverter ${c.label}`, proof: (feederOver ? `Beban kabel inverter terberat ${pct(inverterMost(base))} menjadi ${pct(inverterMost(t.s))}` : `Tegangan tertinggi ${pct(now.vMax)} menjadi ${pct(t.w.vMax)}`) + "." + worse(t.s), apply: { electrical: { acCableId: c.id } } });
      break;
    }
  }
  if ((high || low) && hasTrafo) for (const step of high ? [-2.5, -5] : [2.5, 5]) {
    const v = tap + step, t = tried({ site: { trafoTapPct: v } });
    if (!cures(t, "vHigh", "vLow")) continue;
    out.push({ id: "tap", problem: high ? `Tegangan naik sampai ${pct(now.vMax)}` : `Tegangan turun sampai ${pct(now.vMin)}`, fix: `Tap trafo ${v > 0 ? "+" : ""}${num(v, 1)} %`, proof: `Tegangan di semua kasus antara ${pct(t.w.vMin)} dan ${pct(t.w.vMax)}.${worse(t.s)}`, apply: { site: { trafoTapPct: v } } });
    break;
  }
  if (high) for (const pf of PF) {
    if (pf >= (site.invPf ?? 1) && site.invPfMode?.startsWith("Menyerap")) continue;
    const change = { invPf: pf, invPfMode: "Menyerap daya reaktif" }, t = tried({ site: change });
    if (!cures(t, "vHigh")) continue;
    out.push({ id: "pf", problem: `Tegangan naik sampai ${pct(now.vMax)}`, fix: `Setel inverter cos φ ${num(pf, 2)}, menyerap daya reaktif`, proof: `Tegangan tertinggi ${pct(t.w.vMax)}. Daya aktif sedikit turun kalau arus inverter sudah penuh.${worse(t.s)}`, apply: { site: change } });
    break;
  }
  const noon = base.cases.find((c) => c.id === "siang")?.flow;
  if (high && noon && noon.exchangeKw < 0) {
    // The limiter only helps the case it limits; the one without it stays judged, and is said.
    const limited = (t: ReturnType<typeof tried>) => Math.max(...[...t.s.cases.find((c) => c.id === "ekspor")!.range!.values()].map((r) => r.vMax));
    let lo = 0, hi = Math.floor(Math.min(-noon.exchangeKw, site.exportKw ?? Infinity)), found = -1;
    for (let i = 0; i < 12 && lo <= hi; i++) { const mid = Math.floor((lo + hi) / 2); if (limited(tried({ site: { exportKw: mid } })) <= V_MAX_PCT) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    const t = found >= 0 && found !== site.exportKw ? tried({ site: { exportKw: found } }) : null;
    if (t && !t.added.length) out.push({ id: "export", problem: `Tegangan naik sampai ${pct(now.vMax)} saat ekspor`, fix: `Batasi ekspor ${num(found)} kW di inverter`, proof: `Dengan pembatas tegangan tertinggi ${pct(limited(t))}. Kalau pembatas gagal tetap ${pct(t.w.vMax)}, jadi perbaikan lain masih perlu.${worse(t.s)}`, apply: { site: { exportKw: found } } });
  }
  if (now.trafo > 100 && site.trafoKva) for (const kva of TRAFO_KVA.filter((k) => k > site.trafoKva!)) {
    const t = tried({ site: { trafoKva: kva, trafoPkKw: undefined } });
    if (t.w.trafo > 100) continue;
    // A larger transformer lets more current into a fault: everything that then fails is listed with it.
    const also = [...new Set(t.s.findings.filter((f) => ["icu", "icw", "ipk", "cap"].includes(f.check) || !had.has(id(f))).map((f) => f.text))];
    out.push({ id: "trafo", problem: `Trafo terbebani ${pct(now.trafo)}`, fix: `Trafo paling sedikit ${num(kva)} kVA`, proof: `Dengan uk yang sama, beban trafo ${pct(t.w.trafo)}. ${also.length ? `Yang ikut harus diganti atau dibereskan: ${also.join("; ")}.` : "Tidak ada hal lain yang melewati batas."}${worse(t.s)} Isi data pelat nama setelah trafonya dipilih.` });
    break;
  }
  if (now.busbar > 100) out.push({ id: "busbar", problem: `Busbar terbebani ${pct(now.busbar)}`, fix: "Pindahkan titik sambung PLTS, atau pakai busbar yang lebih besar", proof: "Ulangi hitungan setelah data panel baru diisi." });
  if (base.sc) for (const n of base.net.nodes) {
    const b = base.sc.get(n.id), up = (v: number) => num(Math.ceil(v * 10) / 10, 1), has = (c: Check) => had.has(`${n.id}:${c}:`);
    if (has("icu")) out.push({ id: `icu-${n.id}`, problem: `Icu pemutus ${n.label} ${num(n.icuKa!, 1)} kA, arus gangguan ${beside(b!.ik3!, 1, n.icuKa)} kA`, fix: `Pemutus dengan Icu paling sedikit ${up(b!.ik3!)} kA`, proof: "Arus gangguan dihitung dari data di atas; pilih kelas Icu berikutnya dari katalog." });
    if (has("icw")) out.push({ id: `icw-${n.id}`, problem: `Icw busbar ${n.label} ${num(n.icwKa!, 1)} kA, arus gangguan ${beside(b!.ik3!, 1, n.icwKa)} kA`, fix: `Busbar dengan Icw paling sedikit ${up(b!.ik3!)} kA`, proof: "Atau ahli membuktikan pemutus di hulunya membatasi arus itu." });
    if (has("ipk")) out.push({ id: `icw-ipk-${n.id}`, problem: `Ipk busbar ${n.label} ${num(n.ipkKa!, 1)} kA, arus puncak ${beside(b!.ip!, 1, n.ipkKa)} kA`, fix: `Busbar dengan Ipk paling sedikit ${up(b!.ip!)} kA`, proof: "Atau ahli membuktikan pemutus di hulunya membatasi arus puncak itu." });
  }
  const res = base.harm?.resonances.find((r) => base.harm!.orders.some((o) => Math.abs(o.h - r.order) <= 1.5));
  if (res) out.push({ id: "resonance", problem: `Kapasitor bank ${num(res.kvar, 0)} kvar beresonansi di sekitar orde ${num(res.order, 1)}`, fix: "Kapasitor dengan reaktor peredam (detuned), atau ubah ukurannya", proof: "Ditentukan ahli dari data kapasitor. Isi ulang ukurannya untuk melihat hasilnya." });
  return out;
}
