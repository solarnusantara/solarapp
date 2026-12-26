// On the protection screen: record the building's lightning protection and see at once what follows from it.
import { num } from "./format";
import { LPS_GROUP, LPS_HAS, LPS_SOURCE, lightning } from "./lightning";
import SiteFields from "./SiteFields";
import { Row, Section } from "./ui";
import type { StudioData } from "./useStudioData";

const WORD = { unknown: "Belum dicatat", none: "Tidak ada penangkal petir", apart: "Jarak pisah cukup", close: "Terlalu dekat", unproven: "Jarak pisah belum terbukti" } as const;

export default function LightningPanel({ data }: { data: StudioData }) {
  const site = data.design.site, a = lightning(site);
  const fields = site.lpsExists === LPS_HAS ? LPS_GROUP.fields : LPS_GROUP.fields.slice(0, 1);
  return (
    <Section title="Penangkal petir" end={<span className="s2-unit">{WORD[a.state]}</span>}>
      <SiteFields data={data} fields={fields} />
      {site.lpsExists === LPS_HAS && <><Row label="Jarak pisah minimal (sementara)" value={a.needM === null ? "Perlu data" : `${num(a.needM, 2)} m`} tone={a.state === "close" ? "error" : undefined} /><Row label="SPD yang dipakai" value={`Tipe ${a.spd}`} /></>}
      {a.notes.slice(site.lpsExists === LPS_HAS ? 1 : 0).map((n) => <p key={n} className={`s2-note ${a.state === "close" ? "is-warn" : ""}`}>{n}</p>)}
      {a.state === "unknown" && <p className="s2-note">Catat dari survey. Jawabannya tercetak di lembar pembumian EL-003; tandai juga terminal udaranya di Gambar.</p>}
      {site.lpsExists === LPS_HAS && <p className="s2-note">{LPS_SOURCE}</p>}
    </Section>
  );
}
