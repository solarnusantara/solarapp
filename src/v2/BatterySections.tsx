// The battery as the other result screens show it. Every number comes from the one ready result.
import { batteryRows, designedBattery } from "./battery";
import { State } from "./BatteryScreen";
import { useBattery } from "./batteryStore";
import { num, rupiah } from "./format";
import type { ModuleId } from "./steps";
import { Row, Section, Table } from "./ui";
import type { StudioData } from "./useStudioData";

interface Props { data: StudioData; go: (m: ModuleId) => void }

/** Energy of the year without and with the battery, both from the engine. Nothing for a project without one. */
export function BatteryEnergy({ data, go }: Props) {
  const { result, retry } = useBattery(data);
  if (result.state === "none") return null;
  const mwh = (kwh: number) => `${num(kwh / 1000, 1)} MWh`;
  return (
    <Section title="Dengan baterai" end={<button type="button" className="s2-link" onClick={() => go("battery")}>Buka Baterai</button>}>
      <State result={result} go={go} retry={retry} />
      {result.state === "ready" && result.row.phantomKwh > 0 && <p className="s2-note">Mesin hitung mencatat {mwh(result.row.phantomKwh)} isi dari surya saat baterai sudah penuh. Rugi di sini sudah dikoreksi dari energi yang benar-benar keluar; tagihan dan puncak tidak terpengaruh.</p>}
      {result.state === "ready" && <Table label="Energi tanpa dan dengan baterai" empty="" rowKey={(r) => r[0]} rows={[
        ["PLTS langsung dan lepasan baterai", mwh(result.study.base.selfKwh), mwh(result.row.selfKwh)],
        ["Diekspor", mwh(result.study.base.exportKwh), result.row.exportKwh === null ? "belum bisa dihitung" : mwh(result.row.exportKwh)],
        ["Rugi isi dan lepas baterai", "-", mwh(result.row.lossKwh)],
      ] as Array<[string, string, string]>} cols={[{ head: "Setahun, dari mesin hitung", cell: (r) => r[0] }, { head: "PLTS saja", right: true, cell: (r) => r[1] }, { head: "PLTS + baterai", right: true, cell: (r) => r[2] }]} />}
    </Section>
  );
}

/** The battery as its own money line, beside the PV alone. */
export function BatteryMoney({ data, go, pvCapex, pvSaving }: Props & { pvCapex: number; pvSaving: number }) {
  const { result, retry } = useBattery(data);
  if (result.state === "none") return null;
  return (
    <Section title="Baterai, dihitung terpisah" end={<button type="button" className="s2-link" onClick={() => go("battery")}>Buka Baterai</button>}>
      <State result={result} go={go} retry={retry} />
      {result.state === "ready" && <>
        <Table label="PLTS saja dan dengan baterai" empty="" rowKey={(r) => r[0]} rows={[
          ["Biaya", pvCapex > 0 ? rupiah(pvCapex) : "isi capex", result.capex === null ? "isi harga" : rupiah(result.capex), pvCapex > 0 && result.capex !== null ? rupiah(pvCapex + result.capex) : "-"],
          ["Hemat tahun pertama", rupiah(pvSaving), rupiah(result.saving.total), rupiah(pvSaving + result.saving.total)],
        ] as Array<[string, string, string, string]>} cols={[{ head: "", cell: (r) => r[0] }, { head: "PLTS saja", right: true, cell: (r) => r[1] }, { head: "Baterai", right: true, cell: (r) => r[2] }, { head: "Jumlah", right: true, cell: (r) => r[3] }]} />
        {batteryRows(result).filter(([k]) => k.startsWith("Balik modal") || k.startsWith("Tambah daya")).map(([k, v]) => <Row key={k} label={k} value={v} />)}
        <p className="s2-note">Hemat PLTS memakai tarif di layar ini; hemat baterai memakai tagihan dari mesin hitung. NPV, IRR, payback dan LCOE di layar ini untuk PLTS saja.</p>
      </>}
    </Section>
  );
}

/** Report page and proposal slide: the computed lines, or what is designed with no number that is not computed. */
export function useBatteryPrint(data: StudioData): { rows: Array<[string, string]>; ready: boolean } | null {
  const { result } = useBattery(data);
  const b = data.design.battery, d = designedBattery(data.layout);
  if (!d || !b) return null;
  const spec: Array<[string, string]> = [["Baterai", `${num(b.count)} × ${b.name}`], ["Kapasitas", `${num(b.capacityKwh, 1)} kWh`], ["Daya", `${num(b.powerKw, 1)} kW`], ["Sambungan", b.bus === "panel-ac" ? "Sisi AC, panel ACDB" : b.bus ? "Sisi DC, inverter hybrid" : "Belum ada: inverter bukan hybrid"]];
  // The engine has no DC path for the circuit built here, so a DC design is printed with what its numbers really are.
  const as: Array<[string, string]> = b.bus === "inverter-dc" ? [["Cara dihitung", "Energi dihitung seperti sambungan AC"]] : [];
  return result.state === "ready" ? { rows: [...spec, ...as, ...batteryRows(result).slice(1)], ready: true } : { rows: spec, ready: false };
}
