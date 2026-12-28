import { useState, type ReactNode } from "react";
import { Box, Camera, Check, Copy, Minus, Pause, Play, Plus, RotateCcw, Save, Sparkles, Square, Sun } from "lucide-react";
import { NumberField } from "./LayoutFrame";
import { num } from "./format";
import { Row, Section } from "./ui";

export type View = "iso" | "top" | "north" | "south";
export interface SunPos { azimuth: number; elevation: number }
interface Props {
  projectId?: string;
  canvas: ReactNode; notice: ReactNode;
  modules: number; kwp: number; obstacles: number;
  sun: SunPos; date: string; hour: number; zone: string; playing: boolean;
  curves: Array<{ label: string; color: string; points: SunPos[] }>;
  surface: string; surfaces: Array<[string, string]>; ridge: "NS" | "WE"; fit: string;
  size: { w: number; h: number; wall: number; pitch: number };
  /** The roof takes its slope from the segments. */
  pitchFollows: boolean; onPitchFollow: () => void;
  saved: string | null; dem: { busy: boolean; note: string } | null;
  /** Keeps pictures of the model for the report; undefined when there is no project to keep them in. */
  onKeep?: (kind: "view" | "shade") => void; keep: { busy: boolean; note: string };
  /** The roof map on the modules and its key. */ mapKey?: ReactNode;
  onDate: (d: string) => void; onHour: (h: number) => void; onPlay: () => void; onView: (v: View) => void; onZoom: (f: number) => void;
  onSurface: (s: string) => void; onRidge: (r: "NS" | "WE") => void; onFit: (f: "fit-panels" | "full-site") => void;
  onSize: (p: Partial<{ w: number; h: number; wall: number; pitch: number }>) => void; onDxf: (f: File) => void; dxfNote: string; onDem: () => void;
}

const day0 = (y: number) => Date.UTC(y, 0, 1);
const dayOf = (d: string) => Math.round((Date.parse(d) - day0(Number(d.slice(0, 4)))) / 864e5);
const clock = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}.${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

/** Sky seen from below: north up, east right, horizon on the rim, overhead in the middle. */
function SunChart({ curves, sun }: Pick<Props, "curves" | "sun">) {
  const at = (s: SunPos) => { const r = ((90 - s.elevation) / 90) * 90, a = (s.azimuth * Math.PI) / 180; return [110 + r * Math.sin(a), 105 - r * Math.cos(a)] as const; };
  const [x, y] = at(sun);
  return (
    <figure className="s2-sun">
      <svg viewBox="0 0 220 210" role="img" aria-label={`Matahari di azimuth ${num(sun.azimuth, 0)}°, elevasi ${num(sun.elevation, 0)}°`}>
        {[90, 60, 30].map((r) => <circle key={r} cx={110} cy={105} r={r} />)}
        <path d="M110 15V195M20 105H200" />
        {curves.map((c) => <polyline key={c.label} points={c.points.map((p) => at(p).map((v) => v.toFixed(1)).join()).join(" ")} style={{ stroke: c.color }} />)}
        {sun.elevation > 0 && <circle className="is-sun" cx={x} cy={y} r={5} />}
        <text x={110} y={10}>U</text><text x={209} y={109}>T</text><text x={110} y={207}>S</text><text x={10} y={109}>B</text>
      </svg>
      <figcaption>{!curves.length && "Isi lokasi proyek agar arah matahari dan bayangan benar."}{curves.map((c) => <span key={c.label}><i style={{ background: c.color }} />{c.label}</span>)}</figcaption>
    </figure>
  );
}

export default function View3DFrame(p: Props) {
  const [editMode, setEditMode] = useState<"manual" | "mcp">("manual");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState("");
  const [mcpNote, setMcpNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const year = Number(p.date.slice(0, 4));
  const views: Array<[View, string, ReactNode]> = [["iso", "Isometrik", <Box size={14} />], ["top", "Atas", <Square size={14} />], ["north", "Dari utara", <Sun size={14} />], ["south", "Dari selatan", <Sun size={14} />]];
  const roof = p.surface !== "terrain" && p.surface !== "flat";

  const currentSceneJson = JSON.stringify(
    {
      schema: "sonus-3d-scene/v1",
      projectId: p.projectId ?? null,
      surface: p.surface,
      ridge: p.ridge,
      fit: p.fit,
      size: {
        w: Number(p.size.w.toFixed(1)),
        h: Number(p.size.h.toFixed(1)),
        wall: Number(p.size.wall.toFixed(1)),
        pitch: Number(p.size.pitch.toFixed(1)),
      },
      sun: { date: p.date, hour: p.hour },
      camera: "iso",
    },
    null,
    2
  );

  const samplePrompt = `Ubah scene 3D proyek "${p.projectId || "active"}" (atap ${p.size.w}×${p.size.h} m, miring ${p.size.pitch}°) ke JSON sonus-3d-scene/v1: atap datar/pelana, dinding 8 m, dan arah matahari 21 Des jam 15.00.`;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setMcpNote({ text: "Gagal menyalin ke clipboard.", bad: true });
    }
  };

  const applySceneJson = () => {
    try {
      const raw = JSON.parse(jsonText.trim() || currentSceneJson);
      if (!raw || typeof raw !== "object") throw new Error("JSON harus berupa objek.");
      const allowedSurfaces = new Set(p.surfaces.map(([v]) => v));
      if (typeof raw.surface === "string" && allowedSurfaces.has(raw.surface)) {
        p.onSurface(raw.surface);
      }
      if (raw.ridge === "NS" || raw.ridge === "WE") {
        p.onRidge(raw.ridge);
      }
      if (raw.fit === "fit-panels" || raw.fit === "full-site") {
        p.onFit(raw.fit);
      }
      if (raw.size && typeof raw.size === "object") {
        const patch: Partial<{ w: number; h: number; wall: number; pitch: number }> = {};
        if (Number.isFinite(raw.size.w)) patch.w = Math.max(10, Math.min(500, Number(raw.size.w)));
        if (Number.isFinite(raw.size.h)) patch.h = Math.max(10, Math.min(500, Number(raw.size.h)));
        if (Number.isFinite(raw.size.wall)) patch.wall = Math.max(2, Math.min(30, Number(raw.size.wall)));
        if (Number.isFinite(raw.size.pitch)) patch.pitch = Math.max(1, Math.min(60, Number(raw.size.pitch)));
        if (Object.keys(patch).length > 0) p.onSize(patch);
      }
      if (raw.sun && typeof raw.sun === "object") {
        if (typeof raw.sun.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.sun.date)) p.onDate(raw.sun.date);
        if (Number.isFinite(raw.sun.hour)) p.onHour(Math.max(6, Math.min(18, Number(raw.sun.hour))));
      }
      if (raw.camera === "iso" || raw.camera === "top" || raw.camera === "north" || raw.camera === "south") {
        p.onView(raw.camera);
      }
      setMcpNote({ text: "JSON scene diterapkan ke viewport 3D." });
    } catch (err) {
      setMcpNote({ text: err instanceof Error ? err.message : "Format JSON tidak valid.", bad: true });
    }
  };

  return (
    <section className="s2-cad" aria-label="3D dan bayangan">
      <aside className="s2-objects s2-3d-left" aria-label="Kamera dan bangunan">
        <div className="s2-toggle" role="group" aria-label="Mode edit 3D" style={{ marginBottom: 10 }}>
          <button type="button" aria-pressed={editMode === "manual"} onClick={() => setEditMode("manual")}>Manual</button>
          <button type="button" aria-pressed={editMode === "mcp"} onClick={() => { setEditMode("mcp"); if (!jsonText) setJsonText(currentSceneJson); setMcpNote(null); }} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Sparkles size={12} aria-hidden="true" />AI / MCP
          </button>
        </div>

        {editMode === "mcp" ? (
          <div style={{ display: "grid", gap: 10 }}>
            <Section title="Bridge MCP & JSON">
              <p className="s2-note" style={{ marginTop: 0 }}>
                Edit 3D aman via skema <strong>sonus-3d-scene/v1</strong> (tanpa eksekusi kode Three.js mentah).
              </p>
              <div style={{ display: "grid", gap: 6 }}>
                <button type="button" className="s2-btn is-wide" onClick={() => void copyText("id", p.projectId || "")} disabled={!p.projectId}>
                  {copiedKey === "id" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copiedKey === "id" ? "Project ID tersalin" : "Salin Project ID"}
                </button>
                <button type="button" className="s2-btn is-wide" onClick={() => void copyText("prompt", samplePrompt)}>
                  {copiedKey === "prompt" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copiedKey === "prompt" ? "Prompt AI tersalin" : "Salin Contoh Prompt"}
                </button>
                <button type="button" className="s2-btn is-wide" onClick={() => { setJsonText(currentSceneJson); setMcpNote({ text: "JSON diperbarui dari scene aktif." }); }}>
                  <RotateCcw size={13} aria-hidden="true" /> Ambil Scene Saat Ini
                </button>
              </div>
            </Section>

            <label className="s2-field">
              JSON Scene (tempel hasil AI)
              <textarea
                value={jsonText || currentSceneJson}
                onChange={(e) => setJsonText(e.target.value)}
                rows={11}
                spellCheck={false}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  fontFamily: "monospace",
                  fontSize: 10.5,
                  lineHeight: 1.4,
                  background: "#09100c",
                  color: "#cfe0d5",
                  border: "1px solid #24382b",
                  borderRadius: 6,
                  padding: "7px 8px",
                  resize: "vertical",
                }}
              />
            </label>

            <button type="button" className="s2-btn is-primary is-wide" onClick={applySceneJson}>
              <Check size={14} aria-hidden="true" /> Terapkan JSON ke 3D
            </button>

            {mcpNote && (
              <p className={`s2-note ${mcpNote.bad ? "is-error" : ""}`} role="status" style={{ margin: 0 }}>
                {mcpNote.text}
              </p>
            )}

            <p className="s2-note" style={{ margin: 0, fontSize: 10.5 }}>
              MCP tools: <code>get_3d_scene</code>, <code>update_3d_building</code>, <code>set_sun_camera</code>.
            </p>
          </div>
        ) : (
        <>
        <h2>Kamera</h2>
        <div className="s2-group">{views.map(([id, label, icon]) => <button type="button" key={id} onClick={() => p.onView(id)}>{icon}<span>{label}</span></button>)}</div>
        <h2>Bangunan</h2>
        <label className="s2-field">Bentuk atap
          <select className="s2-select" value={p.surface} onChange={(e) => p.onSurface(e.target.value)}>{p.surfaces.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        {roof && (
          <>
            <div className="s2-field">Arah bubungan
              <div className="s2-toggle" role="group" aria-label="Arah bubungan">
                <button type="button" aria-pressed={p.ridge === "NS"} onClick={() => p.onRidge("NS")}>Atas-bawah</button>
                <button type="button" aria-pressed={p.ridge === "WE"} onClick={() => p.onRidge("WE")}>Kiri-kanan</button>
              </div>
            </div>
            <div className="s2-field">Ukuran mengikuti
              <div className="s2-toggle" role="group" aria-label="Ukuran mengikuti">
                <button type="button" aria-pressed={p.fit === "fit-panels"} onClick={() => p.onFit("fit-panels")}>Modul</button>
                <button type="button" aria-pressed={p.fit === "full-site"} onClick={() => p.onFit("full-site")}>Area peta</button>
              </div>
            </div>
            <div className="s2-form-2">
              <NumberField label="Panjang" unit="m" min={10} max={500} value={p.size.w} onCommit={(w) => p.onSize({ w })} />
              <NumberField label="Lebar" unit="m" min={10} max={500} value={p.size.h} onCommit={(h) => p.onSize({ h })} />
              <NumberField label="Dinding" unit="m" digits={1} min={2} max={30} value={p.size.wall} onCommit={(wall) => p.onSize({ wall })} />
              <NumberField label="Miring" unit="°" digits={1} min={1} max={60} value={p.size.pitch} onCommit={(pitch) => p.onSize({ pitch })} />
            </div>
            {p.pitchFollows ? <p className="s2-note">Kemiringan mengikuti segmen di Layout.</p> : <button type="button" className="s2-link" onClick={p.onPitchFollow}>Ikuti kemiringan segmen</button>}
            <label className="s2-btn is-wide">Ukuran dari DXF<input type="file" accept=".dxf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onDxf(f); e.target.value = ""; }} /></label>
            {p.dxfNote && <p className="s2-note" role="status">{p.dxfNote}</p>}
          </>
        )}
        {!roof && p.dem && <><button type="button" className="s2-btn is-wide" disabled={p.dem.busy} onClick={p.onDem}>{p.dem.busy ? "Mengambil elevasi" : "Ambil elevasi tanah"}</button>{p.dem.note && <p className="s2-note" role="status">{p.dem.note}</p>}</>}
        {p.saved && <p className="s2-note"><Save size={12} aria-hidden="true" /> Bentuk bangunan tersimpan {p.saved}</p>}
        </>
        )}
      </aside>
      <div className="s2-canvas">
        {p.canvas}{p.notice}
        <p className="s2-sun-chip"><Sun size={14} aria-hidden="true" /><b>{clock(p.hour)} {p.zone}</b> {p.sun.elevation > 0 ? `elevasi ${num(p.sun.elevation, 1)}°, azimut ${num(p.sun.azimuth, 1)}°` : "matahari di bawah horizon"}</p>
        <div className="s2-float s2-3d-zoom"><div><button type="button" onClick={() => p.onZoom(1.22)} aria-label="Perkecil"><Minus size={14} /></button><button type="button" onClick={() => p.onView("iso")} aria-label="Kembalikan sudut pandang"><RotateCcw size={14} /></button><button type="button" onClick={() => p.onZoom(0.82)} aria-label="Perbesar"><Plus size={14} /></button></div></div>
        <div className="s2-time">
          <button type="button" className="s2-icon" onClick={p.onPlay} aria-label={p.playing ? "Jeda" : "Putar jam"}>{p.playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <label><span>Tanggal<b>{new Date(p.date).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" })}</b></span>
            <input type="range" min={0} max={364} value={Math.min(364, dayOf(p.date))} onChange={(e) => p.onDate(new Date(day0(year) + Number(e.target.value) * 864e5).toISOString().slice(0, 10))} /></label>
          <label><span>Jam, {p.zone}<b>{clock(p.hour)}</b></span>
            <input type="range" min={6} max={18} step={0.25} value={p.hour} onChange={(e) => p.onHour(Number(e.target.value))} /></label>
        </div>
      </div>
      <aside className="s2-side" aria-label="Matahari">
        {p.mapKey}
        <Section title="Matahari"><SunChart curves={p.curves} sun={p.sun} /></Section>
        <Section title="Tanggal acuan">
          <div className="s2-toggle">{[["03-21", "21 Mar"], ["06-21", "21 Jun"], ["12-21", "21 Des"]].map(([d, l]) => <button type="button" key={d} aria-pressed={p.date.slice(5) === d} onClick={() => p.onDate(`${year}-${d}`)}>{l}</button>)}</div>
        </Section>
        {p.onKeep && <Section title="Gambar untuk laporan">
          <button type="button" className="s2-btn is-wide" disabled={p.keep.busy} onClick={() => p.onKeep!("view")}><Camera size={14} aria-hidden="true" />Simpan sudut ini</button>
          <button type="button" className="s2-btn is-wide" disabled={p.keep.busy} onClick={() => p.onKeep!("shade")}>Simpan 4 gambar bayangan</button>
          <p className="s2-note" role="status">{p.keep.note || "Bayangan diambil pada 21 Jun dan 21 Des, pukul 09.00 dan 15.00, dari sudut ini."}</p>
        </Section>}
        <Section title="Dalam model">
          <Row label="Modul" value={num(p.modules)} />
          <Row label="Kapasitas DC" value={`${num(p.kwp, 1)} kWp`} />
          <Row label="Penghalang" value={p.obstacles ? num(p.obstacles) : "belum ada"} />
        </Section>
        <p className="s2-note">Energi ikut berkurang oleh penghalang di Layout yang tingginya sudah diisi, dihitung menurut kemiringan tiap segmen, dengan lisplang dianggap sama tinggi. Bentuk bangunan di sini adalah pendekatan, bukan hasil ukur.</p>
      </aside>
    </section>
  );
}
