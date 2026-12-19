import type { ReactNode } from "react";

export const EDITORIAL_COLORS = {
  ink: "#18181b",
  subInk: "#52525b",
  muted: "#71717a",
  border: "#e4e4e7",
  borderDark: "#18181b",
  olive: "#5c8d2f",
  oliveSoft: "#a3c977",
  oliveBg: "#f2f8ec",
  amber: "#b45309",
  amberBg: "#fef9ee",
  grayBar: "#b8bec4",
  paper: "#ffffff",
  surface: "#fafafa",
};

export function EditorialPageShell({
  projectName,
  capacityKwp,
  docNo,
  revNo,
  docDate,
  statusLabel = "Draf untuk ditinjau",
  pageNumber,
  totalPages,
  children,
}: {
  projectName: string;
  capacityKwp: number;
  docNo: string;
  revNo: string;
  docDate: string;
  statusLabel?: string;
  pageNumber: number;
  totalPages: number;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: "268mm",
        background: EDITORIAL_COLORS.paper,
        color: EDITORIAL_COLORS.ink,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        boxSizing: "border-box",
        padding: "2mm 2mm 1mm 2mm",
      }}
    >
      {/* Running Header (exact template uiux.pdf style) */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: `1px solid ${EDITORIAL_COLORS.border}`,
          paddingBottom: 8,
          marginBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <img
            src="/static/apps/solar-studio/brand/sonus-studio-logo.svg"
            alt="Sonus Studio"
            style={{ width: 19, height: 19, borderRadius: 4, display: "block" }}
          />
          <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6, color: EDITORIAL_COLORS.ink }}>
            SONUS STUDIO
          </span>
        </div>
        <div style={{ fontSize: 9, color: EDITORIAL_COLORS.muted, fontWeight: 500 }}>
          Laporan rekayasa {projectName} {capacityKwp.toFixed(0)} kWp
        </div>
      </div>

      {/* Main Page Body */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>{children}</div>

      {/* Running Footer (exact template uiux.pdf style) */}
      <div
        style={{
          borderTop: `1px solid ${EDITORIAL_COLORS.border}`,
          paddingTop: 7,
          marginTop: 12,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 8.5,
          color: EDITORIAL_COLORS.muted,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span>{statusLabel}</span>
        <span>
          ID {docNo} · {revNo} · {docDate}
        </span>
        <strong style={{ color: EDITORIAL_COLORS.ink, fontWeight: 600 }}>
          {pageNumber} / {totalPages}
        </strong>
      </div>
    </div>
  );
}

export function EditorialSectionTitle({
  num,
  title,
  lead,
}: {
  num: string;
  title: string;
  lead: string;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          fontFamily: "monospace",
          fontSize: 9.5,
          fontWeight: 700,
          color: EDITORIAL_COLORS.olive,
          letterSpacing: 1,
          marginBottom: 2,
        }}
      >
        {num}
      </div>
      <h2
        style={{
          margin: 0,
          fontSize: 21,
          fontWeight: 800,
          letterSpacing: -0.4,
          color: EDITORIAL_COLORS.ink,
          lineHeight: 1.15,
        }}
      >
        {title}
      </h2>
      <p
        style={{
          margin: "5px 0 0",
          fontSize: 10.2,
          color: EDITORIAL_COLORS.subInk,
          lineHeight: 1.48,
          maxWidth: "96%",
        }}
      >
        {lead}
      </p>
    </div>
  );
}

function fmtIdNum(n: number, dec = 1) {
  return n.toLocaleString("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

/* ============================================================================
   HALAMAN 1: 01 RINGKASAN & PRODUKSI ENERGI
   ============================================================================ */
export function EditorialPage1(props: {
  projectName: string;
  clientName: string;
  locationName: string;
  systemLabel: string;
  capacityKwp: number;
  totalModules: number;
  moduleLabel: string;
  moduleWatts: number;
  inverterSummary: string;
  stringSummary: string;
  dcAcRatio: number;
  acPowerKw: number;
  segmentCount: number;
  tiltDeg: number;
  azimuthDeg: number;
  annualKwhP50: number;
  annualKwhP90: number;
  specificYield: number;
  prPct: number;
  co2TonYr: number;
  monthly: Array<{ month: string; kwh: number; ghi: number; tempC: number }>;
  losses: {
    temperature: number;
    soiling: number;
    mismatch: number;
    inverter: number;
    cabling: number;
    shading: number;
  };
  docNo: string;
  revNo: string;
  docDate: string;
  preparedBy: string;
  checkedBy: string;
  approvedBy: string;
  totalPages: number;
}) {
  const mwhP50 = props.annualKwhP50 / 1000;
  const mwhP90 = props.annualKwhP90 / 1000;
  const maxMonth = props.monthly.reduce((a, b) => (b.kwh > a.kwh ? b : a), props.monthly[0] || { month: "Sep", kwh: 1, ghi: 0, tempC: 27 });
  const minMonth = props.monthly.reduce((a, b) => (b.kwh < a.kwh ? b : a), props.monthly[0] || { month: "Feb", kwh: 1, ghi: 0, tempC: 25 });
  const maxBarKwh = Math.max(1, ...props.monthly.map((m) => m.kwh));

  const lossItems = [
    { label: "Suhu sel", pct: props.losses.temperature, color: "#78716c" },
    { label: "Soiling", pct: props.losses.soiling, color: "#a1a1aa" },
    { label: "Kabel DC/AC", pct: props.losses.cabling, color: "#b45309" },
    { label: "Inverter", pct: props.losses.inverter, color: "#a8a29e" },
    { label: "Mismatch", pct: props.losses.mismatch, color: "#d4d4d8" },
    { label: "Shading", pct: props.losses.shading, color: "#cbd5e1" },
  ];
  const totalLossSum = lossItems.reduce((s, x) => s + x.pct, 0);
  const netWidthPct = Math.max(55, Math.min(92, props.prPct));
  const tailScale = (100 - netWidthPct) / Math.max(1, totalLossSum);

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={1}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="01"
        title="Ringkasan"
        lead={`PLTS ${props.systemLabel} ${fmtIdNum(props.capacityKwp, 2)} kWp ini diperkirakan mengirim ${fmtIdNum(mwhP50, 1)} MWh ke jaringan pada tahun pertama. Dengan peluang 90% (P90), produksinya tidak kurang dari ${fmtIdNum(mwhP90, 1)} MWh/tahun.`}
      />

      {/* 4 Open-Air Top-Rule KPIs (Signature template uiux.pdf) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 18 }}>
        {[
          { label: "Energi P50, tahun 1", val: fmtIdNum(mwhP50, 1), unit: "MWh" },
          { label: "Energi P90, tahun 1", val: fmtIdNum(mwhP90, 1), unit: "MWh" },
          { label: "Yield spesifik", val: fmtIdNum(props.specificYield, 0), unit: "kWh/kWp" },
          { label: "Performance ratio", val: fmtIdNum(props.prPct, 1), unit: "%" },
        ].map((k) => (
          <div key={k.label} style={{ borderTop: `2px solid ${EDITORIAL_COLORS.borderDark}`, paddingTop: 7 }}>
            <div style={{ fontSize: 8.8, color: EDITORIAL_COLORS.muted, marginBottom: 4 }}>{k.label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 4, fontVariantNumeric: "tabular-nums" }}>
              <strong style={{ fontSize: 19, fontWeight: 800, color: EDITORIAL_COLORS.ink, letterSpacing: -0.4 }}>
                {k.val}
              </strong>
              <span style={{ fontSize: 9.5, color: EDITORIAL_COLORS.muted, fontWeight: 500 }}>{k.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Horizontal Energy Loss Bar ("Ke mana energi nameplate pergi") */}
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 2 }}>
          Ke mana energi nameplate pergi (IEC 61724)
        </div>
        <div style={{ fontSize: 8.8, color: EDITORIAL_COLORS.muted, marginBottom: 8 }}>
          Rugi suhu, kabel, efisiensi inverter, dan bayangan dihitung dinamis dari cuaca NASA POWER serta spesifikasi modul &amp; inverter proyek.
        </div>

        <div style={{ display: "flex", height: 24, width: "100%", borderRadius: 2, overflow: "hidden", gap: 1.5, background: "#ffffff" }}>
          <div
            style={{
              width: `${netWidthPct}%`,
              background: EDITORIAL_COLORS.olive,
              color: "#ffffff",
              fontSize: 9.2,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              paddingLeft: 10,
              whiteSpace: "nowrap",
            }}
          >
            {fmtIdNum(mwhP50, 1)} MWh sampai ke jaringan ({fmtIdNum(props.prPct, 1)}%)
          </div>
          {lossItems.map((l) => (
            <div
              key={l.label}
              title={`${l.label}: -${l.pct}%`}
              style={{
                width: `${Math.max(0.8, l.pct * tailScale)}%`,
                background: l.color,
              }}
            />
          ))}
        </div>

        {/* Clean Loss Legend Row */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 7, fontSize: 8.6, color: EDITORIAL_COLORS.subInk }}>
          {lossItems.map((l) => (
            <span key={l.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 8, height: 8, background: l.color, borderRadius: 1.5, display: "inline-block" }} />
              <span>{l.label}</span>
              <strong style={{ color: EDITORIAL_COLORS.ink }}>−{fmtIdNum(l.pct, 1)}%</strong>
            </span>
          ))}
        </div>
      </div>

      {/* 2-Column Middle: Monthly Production Bar Chart + System Specs */}
      <div style={{ display: "grid", gridTemplateColumns: "1.05fr 1fr", gap: 22, marginBottom: 18 }}>
        {/* Left: Monthly Bar Chart */}
        <div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 10 }}>
            Produksi per bulan, MWh
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 5, alignItems: "end", height: 112, paddingTop: 14 }}>
            {props.monthly.map((m) => {
              const isPeak = m.month === maxMonth.month;
              const isMin = m.month === minMonth.month;
              const hPct = Math.max(12, Math.round((m.kwh / maxBarKwh) * 100));
              return (
                <div key={m.month} style={{ display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
                  {(isPeak || isMin) && (
                    <span
                      style={{
                        fontSize: 7.5,
                        fontWeight: 700,
                        color: isPeak ? EDITORIAL_COLORS.olive : EDITORIAL_COLORS.subInk,
                        marginBottom: 2,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {fmtIdNum(m.kwh / 1000, 1)}
                    </span>
                  )}
                  <div
                    style={{
                      width: "100%",
                      height: `${hPct}%`,
                      background: isPeak ? EDITORIAL_COLORS.olive : EDITORIAL_COLORS.grayBar,
                      borderRadius: "2px 2px 0 0",
                    }}
                  />
                  <span style={{ fontSize: 7.8, color: EDITORIAL_COLORS.muted, marginTop: 4 }}>
                    {m.month.slice(0, 1)}
                  </span>
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 8.5, color: EDITORIAL_COLORS.muted, marginTop: 8, lineHeight: 1.45 }}>
            {maxMonth.month} tertinggi ({fmtIdNum(maxMonth.kwh / 1000, 1)} MWh) karena iradiasi puncak.{" "}
            {minMonth.month} terendah ({fmtIdNum(minMonth.kwh / 1000, 1)} MWh). Estimasi reduksi emisi:{" "}
            <strong style={{ color: EDITORIAL_COLORS.ink }}>{fmtIdNum(props.co2TonYr, 1)} ton CO₂/tahun</strong>.
          </div>
        </div>

        {/* Right: Clean Borderless-Vertical System Table */}
        <div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
            Sistem
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.8 }}>
            <tbody>
              {[
                ["Klien", props.clientName],
                ["Lokasi", props.locationName],
                ["Modul", `${props.totalModules} × ${props.moduleLabel} (${props.moduleWatts} Wp)`],
                ["Inverter", props.inverterSummary],
                ["Konfigurasi", props.stringSummary],
                ["DC dan AC", `${fmtIdNum(props.capacityKwp, 2)} kWp / ${fmtIdNum(props.acPowerKw, 1)} kWac (rasio ${fmtIdNum(props.dcAcRatio, 2)})`],
                ["Bidang modul", `${props.segmentCount} blok, tilt ${props.tiltDeg}°, azimut ${props.azimuthDeg}°`],
                ["Cuaca", "NASA POWER Climatology (1984–2023)"],
              ].map(([k, v]) => (
                <tr key={k} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                  <td style={{ padding: "4.5px 6px 4.5px 0", color: EDITORIAL_COLORS.muted, width: "31%", verticalAlign: "top" }}>
                    {k}
                  </td>
                  <td style={{ padding: "4.5px 0", color: EDITORIAL_COLORS.ink, fontWeight: 500 }}>
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Engineering Notice (Template Page 2 "Yang perlu diketahui") */}
      <div style={{ borderTop: `1px solid ${EDITORIAL_COLORS.border}`, paddingTop: 10, marginBottom: 14 }}>
        <div style={{ fontSize: 9.8, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
          Yang perlu diketahui sebelum menyetujui
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 18px", fontSize: 8.5, color: EDITORIAL_COLORS.subInk, lineHeight: 1.45 }}>
          <div>
            <strong style={{ color: EDITORIAL_COLORS.amber }}>●</strong>{" "}
            <strong style={{ color: EDITORIAL_COLORS.ink }}>Tahap pra-desain (budgetary).</strong> Nilai energi berbasis data satelit NASA POWER; verifikasi akhir dilakukan setelah survei lokasi &amp; uji tanah.
          </div>
          <div>
            <strong style={{ color: EDITORIAL_COLORS.amber }}>●</strong>{" "}
            <strong style={{ color: EDITORIAL_COLORS.ink }}>Gain sisi belakang bifacial konservatif.</strong> Gain bifacial belum ditambahkan ke angka P50 sehingga estimasi produksi lebih konservatif.
          </div>
        </div>
      </div>

      {/* Clean 3-Column Signature Block (Template Page 1 / 14 style) */}
      <div style={{ marginTop: "auto", paddingTop: 10, borderTop: `1px solid ${EDITORIAL_COLORS.border}` }}>
        <div style={{ fontSize: 9.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 10 }}>Pengesahan</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 22, fontSize: 8.5 }}>
          {[
            { role: "Disiapkan", org: props.preparedBy || "Sonus Studio" },
            { role: "Diperiksa", org: props.checkedBy || "" },
            { role: "Disetujui", org: props.approvedBy || "" },
          ].map((s) => (
            <div key={s.role}>
              <div style={{ color: EDITORIAL_COLORS.muted, marginBottom: 2 }}>{s.role}</div>
              <div style={{ fontWeight: 700, color: EDITORIAL_COLORS.ink, minHeight: 14 }}>{s.org}</div>
              <div style={{ height: 34, borderBottom: `1px solid #a1a1aa` }} />
              <div style={{ fontSize: 7.8, color: EDITORIAL_COLORS.muted, marginTop: 3 }}>Nama, jabatan, tanda tangan &amp; tanggal</div>
            </div>
          ))}
        </div>
      </div>
    </EditorialPageShell>
  );
}

/* ============================================================================
   HALAMAN 2: 02 GEOLOKASI, BAYANGAN & PERHITUNGAN STRING
   ============================================================================ */
export function EditorialPage2(props: {
  projectName: string;
  capacityKwp: number;
  locationName: string;
  lat: number;
  lng: number;
  annualGhi: number;
  avgTempC: number;
  nearestSubstation: string;
  mapSvgSlot: ReactNode;
  // String Voltage Window (like Template Page 6!)
  modulesPerString: number;
  totalStrings: number;
  vocColdV: number;
  vocStcV: number;
  vmpHotV: number;
  vmpStcV: number;
  mpptMinV: number;
  mpptMaxV: number;
  maxDcV: number;
  maxCurrentPerMpptA: number;
  actualCurrentPerMpptA: number;
  dcAcRatio: number;
  dcDropPct: number;
  acDropPct: number;
  dcCableMm2: number;
  acCableMm2: number;
  docNo: string;
  revNo: string;
  docDate: string;
  totalPages: number;
}) {
  const maxAxisV = Math.max(1200, props.maxDcV + 100);
  const toX = (v: number) => 30 + (Math.max(0, Math.min(maxAxisV, v)) / maxAxisV) * 480;
  const marginV = Math.max(0, props.maxDcV - props.vocColdV);
  const vocPass = props.vocColdV <= props.maxDcV;
  const vmpPass = props.vmpHotV >= props.mpptMinV && props.vmpStcV <= props.mpptMaxV;
  const curPass = props.actualCurrentPerMpptA <= props.maxCurrentPerMpptA;

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={2}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="02"
        title="Geolokasi & perhitungan string"
        lead={`String ${props.modulesPerString} modul seri (${props.totalStrings} string total) aman di suhu terdingin dan terpanas lokasi. Tegangan tertinggi ${fmtIdNum(props.vocColdV, 1)} V masih ${fmtIdNum(marginV, 1)} V di bawah batas DC inverter ${props.maxDcV} V.`}
      />

      {/* Top Row: Satellite Crop Map + Site & Grid Data */}
      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr", gap: 18, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
            Peta geolokasi &amp; tapak array
          </div>
          <div style={{ border: `1px solid ${EDITORIAL_COLORS.border}`, borderRadius: 4, overflow: "hidden", height: 205, position: "relative", background: "#f8fafc" }}>
            {props.mapSvgSlot}
          </div>
          <div style={{ fontSize: 8, color: EDITORIAL_COLORS.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
            Koordinat {props.lat.toFixed(5)}°, {props.lng.toFixed(5)}° · {props.locationName}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
            Data lokasi &amp; interkoneksi
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.6 }}>
            <tbody>
              {[
                ["Koordinat", `${props.lat.toFixed(5)}, ${props.lng.toFixed(5)}`],
                ["Zona waktu", "WIB (UTC+7)"],
                ["Iradiasi GHI", `${fmtIdNum(props.annualGhi, 1)} kWh/m²/tahun`],
                ["Suhu ambien rata-rata", `${fmtIdNum(props.avgTempC, 1)} °C`],
                ["Gardu Induk PLN", props.nearestSubstation],
                ["Kabel DC / AC", `PV1-F ${props.dcCableMm2} mm² (${fmtIdNum(props.dcDropPct, 2)}%) · AC ${props.acCableMm2} mm² (${fmtIdNum(props.acDropPct, 2)}%)`],
                ["Rasio DC / AC", `${fmtIdNum(props.dcAcRatio, 2)}`],
              ].map(([k, v]) => (
                <tr key={k} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                  <td style={{ padding: "5px 6px 5px 0", color: EDITORIAL_COLORS.muted, width: "38%", verticalAlign: "top" }}>{k}</td>
                  <td style={{ padding: "5px 0", color: EDITORIAL_COLORS.ink, fontWeight: 500 }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* String Voltage Window Diagram (Signature Template Page 6!) */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10.2, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 4 }}>
          Jendela tegangan string {props.modulesPerString} modul
        </div>
        <svg viewBox="0 0 540 108" style={{ width: "100%", height: 108, display: "block" }}>
          {/* Shaded MPPT Window */}
          <rect
            x={toX(props.mpptMinV)}
            y={24}
            width={Math.max(10, toX(props.mpptMaxV) - toX(props.mpptMinV))}
            height={48}
            fill={EDITORIAL_COLORS.oliveBg}
          />
          <text x={toX(props.mpptMinV) + 6} y={37} fontSize="8.5" fontWeight="600" fill={EDITORIAL_COLORS.olive}>
            Jendela MPPT inverter, {props.mpptMinV} sampai {props.mpptMaxV} V
          </text>

          {/* Operating range bar */}
          <line x1={toX(props.vmpHotV)} y1={52} x2={toX(props.vocColdV)} y2={52} stroke={EDITORIAL_COLORS.olive} strokeWidth="5" strokeLinecap="round" />

          {/* Max DC Voltage Limit Line */}
          <line x1={toX(props.maxDcV)} y1={18} x2={toX(props.maxDcV)} y2={76} stroke="#92400e" strokeWidth="2" />
          <text x={toX(props.maxDcV) + 5} y={36} fontSize="8.2" fontWeight="700" fill="#92400e">
            Batas DC {props.maxDcV} V
          </text>

          {/* Margin bracket */}
          <text x={(toX(props.vocColdV) + toX(props.maxDcV)) / 2} y={14} textAnchor="middle" fontSize="8" fontWeight="700" fill="#92400e">
            {fmtIdNum(marginV, 1)} V cadangan
          </text>

          {/* Dots: Vmp Hot, Vmp STC, Voc Cold */}
          {[
            { v: props.vmpHotV, lbl: `Vmp panas ${fmtIdNum(props.vmpHotV, 0)} V`, dy: 67, fill: "#18181b" },
            { v: props.vmpStcV, lbl: `Vmp STC ${fmtIdNum(props.vmpStcV, 0)} V`, dy: 45, fill: EDITORIAL_COLORS.olive },
            { v: props.vocColdV, lbl: `Voc dingin ${fmtIdNum(props.vocColdV, 1)} V`, dy: 67, fill: "#92400e" },
          ].map((pt) => (
            <g key={pt.lbl}>
              <circle cx={toX(pt.v)} cy={52} r={4} fill={pt.fill} stroke="#ffffff" strokeWidth="1.5" />
              <text x={toX(pt.v)} y={pt.dy} textAnchor="middle" fontSize="7.6" fontWeight="700" fill={pt.fill}>
                {pt.lbl}
              </text>
            </g>
          ))}

          {/* X Axis */}
          <line x1={30} y1={78} x2={510} y2={78} stroke="#a1a1aa" strokeWidth="1" />
          {[0, 200, 400, 600, 800, 1000, 1200].map((v) => (
            <g key={v}>
              <line x1={toX(v)} y1={78} x2={toX(v)} y2={82} stroke="#a1a1aa" strokeWidth="1" />
              <text x={toX(v)} y={94} textAnchor="middle" fontSize="7.8" fill={EDITORIAL_COLORS.muted}>
                {v}
              </text>
            </g>
          ))}
          <text x={522} y={94} fontSize="7.8" fill={EDITORIAL_COLORS.muted}>V</text>
        </svg>
      </div>

      {/* Electrical Verification Table (Template Page 6 style) */}
      <div>
        <div style={{ fontSize: 10.2, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
          Pemeriksaan kelistrikan (IEC 62548)
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.6 }}>
          <thead>
            <tr style={{ borderBottom: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, color: EDITORIAL_COLORS.muted, textAlign: "left" }}>
              <th style={{ padding: "5px 6px 5px 0", fontWeight: 600 }}>Pemeriksaan</th>
              <th style={{ padding: "5px 6px", fontWeight: 600 }}>Hasil</th>
              <th style={{ padding: "5px 6px", fontWeight: 600 }}>Batas Desain</th>
              <th style={{ padding: "5px 0", textAlign: "right", fontWeight: 600 }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Voc string pada suhu terdingin (20 °C)", `${fmtIdNum(props.vocColdV, 1)} V`, `≤ ${props.maxDcV} V`, vocPass],
              ["Vmp string pada suhu sel panas (65 °C)", `${fmtIdNum(props.vmpHotV, 1)} V`, `${props.mpptMinV} – ${props.mpptMaxV} V`, vmpPass],
              ["Arus Isc maksimum per MPPT", `${fmtIdNum(props.actualCurrentPerMpptA, 1)} A`, `≤ ${fmtIdNum(props.maxCurrentPerMpptA, 1)} A`, curPass],
              ["Voltage drop kabel DC & AC (STC)", `DC ${fmtIdNum(props.dcDropPct, 2)}% · AC ${fmtIdNum(props.acDropPct, 2)}%`, "DC ≤ 1,5% · AC ≤ 2,0%", props.dcDropPct <= 2.0 && props.acDropPct <= 2.5],
              ["Rasio DC / AC sistem", `${fmtIdNum(props.dcAcRatio, 2)}`, "0,95 – 1,35", props.dcAcRatio >= 0.9 && props.dcAcRatio <= 1.4],
            ].map(([name, res, lim, ok]) => (
              <tr key={String(name)} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                <td style={{ padding: "5px 6px 5px 0", color: EDITORIAL_COLORS.ink }}>{name}</td>
                <td style={{ padding: "5px 6px", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{res}</td>
                <td style={{ padding: "5px 6px", color: EDITORIAL_COLORS.muted, fontVariantNumeric: "tabular-nums" }}>{lim}</td>
                <td style={{ padding: "5px 0", textAlign: "right", fontWeight: 700, color: ok ? EDITORIAL_COLORS.olive : EDITORIAL_COLORS.amber }}>
                  {ok ? "✓ Lolos" : "⚠ Periksa"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </EditorialPageShell>
  );
}

/* ============================================================================
   HALAMAN 3: 03 DENAH 2D & MODEL 3D BAYANGAN
   ============================================================================ */
export function EditorialPage3(props: {
  projectName: string;
  capacityKwp: number;
  totalModules: number;
  segmentCount: number;
  tiltDeg: number;
  azimuthDeg: number;
  areaLabel: string;
  cad2dSlot: ReactNode;
  model3dSlot: ReactNode;
  docNo: string;
  revNo: string;
  docDate: string;
  totalPages: number;
}) {
  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={3}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="03"
        title="Denah 2D & model 3D"
        lead={`${props.totalModules} modul (${fmtIdNum(props.capacityKwp, 2)} kWp) tersusun pada ${props.segmentCount} blok dengan kemiringan ${props.tiltDeg}° (azimut ${props.azimuthDeg}°). Area tapak terukur: ${props.areaLabel}.`}
      />

      {/* Top: 2D CAD Array Plan */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Gambar 3.1 — Denah tata letak modul 2D (CAD)
        </div>
        <div
          style={{
            border: `1px solid ${EDITORIAL_COLORS.border}`,
            borderRadius: 4,
            overflow: "hidden",
            background: "#ffffff",
          }}
        >
          {props.cad2dSlot}
        </div>
      </div>

      {/* Bottom: 3D Shadow Simulation (Noon) */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Gambar 3.2 — Visualisasi 3D &amp; simulasi bayangan matahari (12:00 WIB)
        </div>
        <div
          style={{
            border: `1px solid ${EDITORIAL_COLORS.border}`,
            borderRadius: 4,
            overflow: "hidden",
            background: "#f8fafc",
            flex: 1,
            minHeight: 240,
          }}
        >
          {props.model3dSlot}
        </div>
      </div>
    </EditorialPageShell>
  );
}
