import { useState } from "react";
import { ClipboardCheck, Download, Plus, Printer, Trash2, Upload } from "lucide-react";

type Props = { lang: "en" | "id" };

const page: React.CSSProperties = {
  color: "var(--text, #e8eef9)",
  display: "grid",
  gap: 16,
  paddingBottom: 24,
};

const card: React.CSSProperties = {
  background: "var(--panel, #111a17)",
  border: "1px solid var(--border, #293a33)",
  borderRadius: 12,
  padding: 18,
};

const field: React.CSSProperties = {
  display: "grid",
  gap: 6,
  color: "var(--muted, #9eb2a8)",
  fontSize: 12,
};

const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "9px 11px",
  borderRadius: 8,
  border: "1px solid var(--border, #35463f)",
  background: "#0c1210",
  color: "var(--text, #e8eef9)",
  fontSize: 13,
  fontFamily: "inherit",
};

const btn: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 13px",
  borderRadius: 8,
  border: "1px solid var(--border, #35463f)",
  background: "#18231e",
  color: "var(--text, #e8eef9)",
  cursor: "pointer",
  fontSize: 12.5,
  fontWeight: 600,
};

type Finding = { id: number; priority: string; description: string; action: string };

export default function SurveyReport({ lang }: Props) {
  const isId = lang === "id";
  const [project, setProject] = useState("PLTS Site Survey");
  const [client, setClient] = useState("");
  const [surveyor, setSurveyor] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState("");
  const [roof, setRoof] = useState("Metal roof");
  const [area, setArea] = useState("0");
  const [supply, setSupply] = useState("400 V, 3-phase");
  const [route, setRoute] = useState("");
  const [notes, setNotes] = useState("");
  const [findings, setFindings] = useState<Finding[]>([
    {
      id: 1,
      priority: "Medium",
      description: isId
        ? "Konfirmasi kondisi atap dan kapasitas struktur"
        : "Confirm roof condition and structural capacity",
      action: isId
        ? "Peroleh persetujuan struktur sebelum instalasi"
        : "Obtain structural approval before installation",
    },
  ]);
  const [photos, setPhotos] = useState<{ name: string; url: string; caption: string }[]>([]);

  const data = {
    project,
    client,
    surveyor,
    date,
    location,
    roof,
    area,
    supply,
    route,
    notes,
    findings,
    photos: photos.map((p) => ({ name: p.name, caption: p.caption })),
  };

  function exportJson() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "survey-report.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div style={page}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "var(--green, #b8f36b)", fontSize: 11, fontWeight: 700, letterSpacing: 1.5 }}>
            {isId ? "01 LOKASI · SURVEY & PLN" : "01 LOCATION · SURVEY & GRID"}
          </div>
          <h1 style={{ fontSize: 24, margin: "6px 0 4px" }}>
            {isId ? "Laporan Survey Lapangan" : "Site Survey Report"}
          </h1>
          <p style={{ margin: 0, color: "var(--muted, #9eb2a8)", fontSize: 13 }}>
            {isId
              ? "Catat kondisi tapak, suplai listrik eksisting, jalur kabel, temuan teknis, dan dokumentasi foto."
              : "Record site conditions, electrical infrastructure, cable route, photos, and engineering findings."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={btn} onClick={exportJson}>
            <Download size={14} /> Export JSON
          </button>
          <button
            style={{ ...btn, background: "var(--green, #b8f36b)", color: "#0c140d", borderColor: "var(--green, #b8f36b)" }}
            onClick={() => window.print()}
          >
            <Printer size={14} /> {isId ? "Cetak / PDF" : "Print / PDF"}
          </button>
        </div>
      </header>

      <section style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
          <ClipboardCheck size={16} color="var(--green, #b8f36b)" />
          <h2 style={{ margin: 0, fontSize: 14 }}>{isId ? "Data Proyek & Lokasi" : "Project & Site"}</h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <label style={field}>
            {isId ? "Nama proyek" : "Project name"}
            <input style={input} value={project} onChange={(e) => setProject(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Klien" : "Client"}
            <input style={input} value={client} onChange={(e) => setClient(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Surveyor" : "Surveyor"}
            <input style={input} value={surveyor} onChange={(e) => setSurveyor(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Tanggal survey" : "Survey date"}
            <input style={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Alamat / koordinat" : "Site address / coordinates"}
            <input style={input} value={location} onChange={(e) => setLocation(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Jenis atap / instalasi" : "Roof / installation type"}
            <select style={input} value={roof} onChange={(e) => setRoof(e.target.value)}>
              <option>Metal roof</option>
              <option>Concrete roof</option>
              <option>Ground-mounted</option>
              <option>Carport</option>
              <option>Other</option>
            </select>
          </label>
          <label style={field}>
            {isId ? "Luas area terpakai (m²)" : "Usable area (m²)"}
            <input style={input} type="number" value={area} onChange={(e) => setArea(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Suplai listrik eksisting" : "Existing electrical supply"}
            <input style={input} value={supply} onChange={(e) => setSupply(e.target.value)} />
          </label>
          <label style={field}>
            {isId ? "Rencana jalur kabel" : "Proposed cable route"}
            <input style={input} value={route} onChange={(e) => setRoute(e.target.value)} />
          </label>
        </div>
        <label style={{ ...field, marginTop: 14 }}>
          {isId ? "Catatan umum" : "General notes"}
          <textarea
            style={{ ...input, minHeight: 84, resize: "vertical" }}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
      </section>

      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 14 }}>{isId ? "Temuan & Tindak Lanjut" : "Findings & Actions"}</h2>
          <button
            style={btn}
            onClick={() => setFindings((a) => [...a, { id: Date.now(), priority: "Medium", description: "", action: "" }])}
          >
            <Plus size={14} /> {isId ? "Tambah Temuan" : "Add Finding"}
          </button>
        </div>
        {findings.length === 0 ? (
          <div style={{ padding: "22px 14px", textAlign: "center", color: "var(--muted, #9eb2a8)", fontSize: 12.5, border: "1px dashed var(--border, #293a33)", borderRadius: 8 }}>
            {isId ? "Belum ada temuan. Klik Tambah Temuan untuk mencatat." : "No findings recorded yet."}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {findings.map((f) => (
              <div
                key={f.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "130px 1fr 1fr auto",
                  gap: 10,
                  alignItems: "end",
                }}
              >
                <label style={field}>
                  {isId ? "Prioritas" : "Priority"}
                  <select
                    style={input}
                    value={f.priority}
                    onChange={(e) => setFindings((a) => a.map((x) => (x.id === f.id ? { ...x, priority: e.target.value } : x)))}
                  >
                    <option>Low</option>
                    <option>Medium</option>
                    <option>High</option>
                  </select>
                </label>
                <label style={field}>
                  {isId ? "Temuan" : "Finding"}
                  <input
                    style={input}
                    value={f.description}
                    onChange={(e) => setFindings((a) => a.map((x) => (x.id === f.id ? { ...x, description: e.target.value } : x)))}
                  />
                </label>
                <label style={field}>
                  {isId ? "Tindak lanjut" : "Recommended action"}
                  <input
                    style={input}
                    value={f.action}
                    onChange={(e) => setFindings((a) => a.map((x) => (x.id === f.id ? { ...x, action: e.target.value } : x)))}
                  />
                </label>
                <button
                  style={{ ...btn, padding: "9px 10px", color: "#f87171" }}
                  onClick={() => setFindings((a) => a.filter((x) => x.id !== f.id))}
                  title={isId ? "Hapus" : "Remove"}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 14 }}>{isId ? "Foto Lapangan" : "Site Photos"}</h2>
          <label style={btn}>
            <Upload size={14} /> {isId ? "Unggah Foto" : "Upload Photos"}
            <input
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                setPhotos((p) => [...p, ...files.map((f) => ({ name: f.name, url: URL.createObjectURL(f), caption: "" }))]);
              }}
            />
          </label>
        </div>
        {photos.length === 0 ? (
          <div style={{ padding: "24px 14px", textAlign: "center", color: "var(--muted, #9eb2a8)", fontSize: 12.5, border: "1px dashed var(--border, #293a33)", borderRadius: 8 }}>
            {isId ? "Belum ada foto survey yang diunggah." : "No site photos uploaded yet."}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
            {photos.map((p, i) => (
              <div key={p.name + i} style={{ border: "1px solid var(--border, #293a33)", padding: 8, borderRadius: 10, background: "#0e1511" }}>
                <img src={p.url} alt={p.name} style={{ width: "100%", height: 124, objectFit: "cover", borderRadius: 6 }} />
                <small style={{ display: "block", marginTop: 6, color: "var(--muted, #9eb2a8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {p.name}
                </small>
                <input
                  style={{ ...input, marginTop: 8, padding: "6px 8px", fontSize: 12 }}
                  placeholder={isId ? "Keterangan foto" : "Photo caption"}
                  value={p.caption}
                  onChange={(e) => setPhotos((a) => a.map((x, j) => (i === j ? { ...x, caption: e.target.value } : x)))}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
