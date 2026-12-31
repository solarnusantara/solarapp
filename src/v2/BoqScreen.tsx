import { whileSaving } from "../collab/busy";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import * as api from "../api";
import { CATEGORY, UNITS, boqCsv, boqTotals, counted, designLines, mergeBoq, toStored, type BoqItem, type BoqRow } from "./boq";
import { basisText } from "./basis";
import { download } from "./download";
import { num, rupiah } from "./format";
import { getCurrentUser } from "../api";
import { fetchQuotes, quoteText, suggestions, wantedPrices, type Quote } from "./prices";
import { mountingInputs } from "./mounting";
import { NumberField } from "./LayoutFrame";
import { readBoq } from "./stored";
import { boqUnpriced, noteBoq } from "./badges";
import type { ModuleId } from "./steps";
import { Cell, Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";
import "./roof/roof.css";

const PPN = 11;
/** A quantity still resting on a guess, a suggestion or an automatic position, or one that cannot be counted yet. */
export const provisional = (r: Pick<BoqRow, "quantity" | "from">) => r.quantity === null || /tebakan|saran otomatis|asumsi|otomatis|belum|perkiraan|menunggu|^(isi|pilih|tandai) /i.test(r.from);

export default function BoqScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const id = data.project?.id ?? null;
  const [stored, setStored] = useState<BoqItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const [cat, setCat] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let live = true;
    setStored(null); setFailed(false); setCat(null); setNote(null);
    if (id) readBoq(id).then((d) => { if (live) setStored(d); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [id, tick]);
  // The tab keeps the same count on the other screens of Hasil.
  useEffect(() => { if (id && stored) noteBoq(id, stored); }, [stored]);
  const lines = useMemo(() => designLines(data.design, data.layout), [data.design, data.layout]);
  const all = useMemo(() => mergeBoq(lines, stored ?? []), [lines, stored]);
  const rows = useMemo(() => counted(all), [all]), old = all.length - rows.length;
  const [showOld, setShowOld] = useState(false);

  const wanted = useMemo(() => JSON.stringify(wantedPrices(data.design, rows)), [data.design, rows]);
  const outside = getCurrentUser().accountType === "external";
  const [quotes, setQuotes] = useState<Quote[] | null | "wait" | "failed">("wait");
  useEffect(() => {
    let live = true;
    // Vendor prices are the purchase prices of Sonus; nobody outside gets them, so there is nothing to ask for.
    if (outside) return setQuotes(null);
    setQuotes("wait");
    fetchQuotes(JSON.parse(wanted)).then((q) => { if (live) setQuotes(q); }, () => { if (live) setQuotes("failed"); });
    return () => { live = false; };
  }, [wanted]);
  const offers = useMemo(() => suggestions(data.design, Array.isArray(quotes) ? quotes : [], mountingInputs(data.layout).railStockM), [quotes, data.design, data.layout]);

  /** Applied to the newest stored list, so two people pricing different lines both keep their numbers. */
  const change = (fn: (rows: BoqRow[]) => BoqRow[]) => {
    if (!id || !stored) return;
    setStored((s) => toStored(fn(mergeBoq(lines, s ?? []))));
    queue.current = queue.current.then(async () => {
      const ok = await whileSaving(async () => {
        const newest = await readBoq(id).catch(() => null);
        const next = newest && toStored(fn(mergeBoq(lines, newest)));
        const done = !!next && (await api.saveProjectBoq(id, next));
        if (done) setStored(next);
        return done;
      });
      setNote(ok ? { text: "Tersimpan" } : { text: "Belum tersimpan. Periksa koneksi atau izin, lalu ubah lagi.", bad: true });
    });
  };
  const patch = (rowId: string, p: Partial<BoqRow>) => change((r) => r.map((x) => (x.id === rowId ? { ...x, ...p } : x)));
  /** Only lines without a price: what somebody typed stays. */
  const fillPrices = () => change((r) => r.map((x) => { const o = offers.get(x.id); return o && !x.unitPrice ? { ...x, unitPrice: o.price, priceFrom: o.from } : x; }));
  const money = (t: string) => Math.max(0, Number(t.replace(/[^\d,]/g, "").replace(",", ".")) || 0);
  const addLine = () => { const at = `item-${Date.now()}`; setCat(null); change((r) => (r.some((x) => x.id === at) ? r : [...r, { id: at, category: "Service", description: "Item baru", specification: "", unit: "paket", quantity: 1, unitPrice: 0, riskPct: 0, from: "", auto: false }])); };

  if (failed) return (
    <Screen label="BoQ"><Title>Bill of Quantities</Title>
      <Empty title="Harga belum bisa dibuka" body="Server tidak menjawab atau sesi berakhir. Tidak ada yang diubah." action={<button type="button" className="s2-btn" onClick={() => setTick((n) => n + 1)}>Coba lagi</button>} /></Screen>
  );
  if (!rows.length || !stored) return (
    <Screen label="BoQ"><Title>Bill of Quantities</Title>
      {stored ? <Empty title="Belum ada yang dihitung" body="Kuantitas muncul setelah modul digambar di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} /> : <Empty title="Membuka BoQ" body="Mengambil harga yang tersimpan." />}
    </Screen>
  );
  const open = rows.filter((r) => !r.unitPrice && offers.has(r.id)).length;
  const t = boqTotals(rows), kwp = data.design.dcKwp, unpriced = boqUnpriced(rows);
  const sum = unpriced ? `${num(unpriced)} item tanpa harga` : "";
  const cats = [...new Set(rows.map((r) => r.category))];
  const shown = (showOld ? all : rows).filter((r) => !cat || r.category === cat);
  const risks = [...new Set(rows.map((r) => r.riskPct ?? 0))];
  const total = (r: BoqRow) => (r.quantity && r.unitPrice ? r.quantity * r.unitPrice * (1 + (r.riskPct ?? 0) / 100) : null);
  const side = (
    <>
      <Section title="Jumlah">
        {!t.goods ? <>
          <p className="s2-note is-warn" role="status"><b>Belum bisa dijumlah: {sum || "qty belum diisi"}</b></p>
          <Row label="PPN" value={`${PPN}%`} />
        </> : <>
          {sum && <p className="s2-note is-warn" role="status"><b>Jumlah belum lengkap: {sum}</b></p>}
          <Row label="Barang dan jasa" value={rupiah(t.goods)} />
          <Row label="Cadangan" value={t.risk ? rupiah(t.risk) : "-"} />
          <Row label="Sebelum PPN" value={rupiah(t.beforeTax)} />
          <Row label={`PPN ${PPN}%`} value={rupiah((t.beforeTax * PPN) / 100)} />
          <Row label="Per kWp, sebelum PPN" value={kwp ? rupiah(t.beforeTax / kwp) : "-"} />
        </>}
        <Row label="Qty terisi" value={`${t.counted} dari ${rows.length}`} />
        <Row label="Harga terisi" value={`${t.priced} dari ${rows.length}`} />
      </Section>
      <NumberField label="Cadangan semua item" unit="%" digits={1} min={0} max={100} value={risks.length === 1 ? risks[0] : NaN} onCommit={(v) => change((r) => r.map((x) => ({ ...x, riskPct: v })))} />
      {risks.length > 1 && <p className="s2-note">Cadangan tiap item berbeda. Mengisi angka ini menyamakannya.</p>}
      <Section title="Harga">
        {open > 0 && <button type="button" className="s2-btn is-wide is-primary" onClick={fillPrices}>Isi {num(open)} harga dari penawaran</button>}
        <p className="s2-note">{quotes === "wait" ? "Mencari harga di penawaran vendor." : quotes === "failed" ? "Penawaran vendor belum bisa dibuka. Harga bisa diketik." : quotes === null ? outside ? "Ketik harga satuan dari pemasok Anda." : "Harga vendor hanya terbuka untuk tim yang boleh melihat katalog SCM. Harga bisa diketik." : "Harga diambil dari penawaran vendor yang tercatat di ERP. Yang sudah diketik tidak diganti."}</p>
      </Section>
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text}</p>
      <button type="button" className="s2-btn is-wide" onClick={() => go("economics")}>Pakai di Ekonomi</button>
    </>
  );
  const chip = (key: string | null, label: string, n: number) => <button type="button" key={key ?? ""} className={cat === key ? "is-on" : undefined} aria-pressed={cat === key} onClick={() => setCat(key)}>{label} <i>{n}</i></button>;
  return (
    <Screen label="BoQ" side={side}>
      <Title sub="Kuantitas dihitung dari desain. Ubah desain, BoQ ikut berubah." end={
        <div className="s2-actions"><button type="button" className="s2-btn" onClick={addLine}><Plus size={14} aria-hidden="true" />Tambah item</button><button type="button" className="s2-btn" onClick={() => download(`BoQ ${data.project?.name ?? ""}.csv`, boqCsv(rows))}><Download size={14} aria-hidden="true" />Unduh CSV</button></div>
      }>Bill of Quantities</Title>
      {old > 0 && <p className="s2-note">{num(old)} baris perkiraan mounting diganti BOM vendor. <button type="button" className="s2-link" aria-pressed={showOld} onClick={() => setShowOld((v) => !v)}>{showOld ? "Sembunyikan perkiraan awal" : "Lihat perkiraan awal"}</button> <button type="button" className="s2-link" onClick={() => void data.session?.patch((d: any) => { const { vendorBom: _gone, ...settings } = d.settings ?? {}; return { ...d, settings }; })}>Lepas BOM vendor</button></p>}
      <div className="s2-catchips" role="group" aria-label="Kategori">{chip(null, "Semua item", rows.length)}{cats.map((c) => chip(c, CATEGORY[c] ?? c, rows.filter((r) => r.category === c).length))}</div>
      <div className="s2-table-wrap">
        <table className="s2-table s2-boq s2-bill" aria-label="Bill of Quantities">
          <colgroup><col style={{ width: "47%" }} /><col style={{ width: "11%" }} /><col style={{ width: "21%" }} /><col style={{ width: "15%" }} /><col style={{ width: "6%" }} /></colgroup>
          <thead><tr><th scope="col">Uraian dan asal kuantitas</th><th scope="col" className="r">Qty</th><th scope="col" className="r">Harga satuan (Rp)</th><th scope="col" className="r">Jumlah</th><th scope="col"><span className="s2-sr">Hapus</span></th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={r.replaced ? "is-replaced" : undefined}>
                <td>{r.auto ? <>{r.description}{r.specification && <small>{r.specification}</small>}</> : (
                  <><Cell label="Uraian" value={r.description} onCommit={(v) => patch(r.id, { description: v })} />
                    <select className="s2-cell" aria-label={`Kategori ${r.description}`} value={r.category} onChange={(e) => patch(r.id, { category: e.target.value })}>{Object.entries(CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></>
                )}
                  <small className={!r.replaced && provisional(r) ? "is-need" : "is-from"}>{r.replaced ? "Perkiraan awal, diganti BOM vendor. Tidak dijumlah." : r.from}</small>
                  {!r.replaced && r.basis && <><small className={r.basis.source ? "is-from" : "is-generic"}>{basisText(r.basis)}</small><small className="is-from">{r.basis.formula}</small></>}</td>
                <td className="r">{r.auto && r.quantity === null ? <button type="button" className="s2-link" title={r.from} onClick={() => go("site")}>Isi data</button> : r.auto ? <b>{num(r.quantity)}</b> : <Cell money label={`Qty ${r.description}`} value={num(r.quantity, (r.quantity ?? 0) % 1 ? 2 : 0)} onCommit={(v) => patch(r.id, { quantity: money(v) })} />}
                  {r.auto ? <small>{r.unit}</small> : <select className="s2-cell r" aria-label={`Satuan ${r.description}`} value={r.unit} onChange={(e) => patch(r.id, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>}</td>
                <td className="r">{r.priceFrom === "Menu Baterai" ? <><b>{num(r.unitPrice)}</b><small><button type="button" className="s2-link" onClick={() => go("battery")}>Menu Baterai</button></small></> : <><Cell money label={`Harga ${r.description}`} value={r.unitPrice ? num(r.unitPrice) : ""} onCommit={(v) => patch(r.id, { unitPrice: money(v), priceFrom: undefined })} />
                  {offers.has(r.id) ? (
                    <select className="s2-cell r" aria-label={`Penawaran ${r.description}`} value="" onChange={(e) => { const q = offers.get(r.id)!.quotes[Number(e.target.value)]; patch(r.id, { unitPrice: q.price, priceFrom: quoteText(q) }); }}>
                      <option value="" disabled>{r.priceFrom ?? (r.unitPrice ? "Diketik. Lihat penawaran" : `Usulan ${num(offers.get(r.id)!.price)}`)}</option>
                      {offers.get(r.id)!.quotes.map((q, i) => <option key={i} value={i}>{num(q.price)}, {quoteText(q)}, {q.product}</option>)}
                    </select>
                  ) : r.priceFrom && <small>{r.priceFrom}</small>}</>}</td>
                <td className="r">{r.replaced ? "-" : num(total(r))}</td>
                <td className="r">{!r.auto && <button type="button" className="s2-icon" aria-label={`Hapus ${r.description}`} onClick={() => change((x) => x.filter((y) => y.id !== r.id))}><Trash2 size={14} /></button>}</td>
              </tr>
            ))}
          </tbody>
          {!cat && <tfoot>{t.goods ? <tr><td colSpan={3}>Total sebelum PPN{sum && `, belum termasuk ${sum}`}</td><td className="r">{num(t.beforeTax)}</td><td /></tr> : <tr><td colSpan={5}>Belum bisa dijumlah: {sum || "qty belum diisi"}</td></tr>}</tfoot>}
        </table>
      </div>
    </Screen>
  );
}
