import { useEffect, useRef, type RefObject } from "react";
import { useClash, usePeers, useSaveState, type LayoutSession, type Peer } from "./session";
import { useOtherSaves } from "./busy";
import "./collab.css";

/** Same person, same colour everywhere; the server picks the index. */
const COLORS = ["#5b9bd5", "#f2935c", "#c58af9", "#4fc3a1", "#f06fa8", "#e0c04c", "#7d8cf5", "#e57373"];
export const peerColor = (p: Pick<Peer, "color">) => COLORS[p.color % COLORS.length];
const firstName = (name: string) => name.trim().split(/\s+/)[0] || "Rekan";

/** Who else has this project open. Two tabs of one person count once. */
export function PeerAvatars({ session, where, onPick }: { session: LayoutSession | null; where: (at: string | null) => string; onPick?: (at: string) => void }) {
  const peers = usePeers(session);
  const layout = useSaveState(session), other = useOtherSaves();
  const save = layout === "saved" && other === "saving" ? "saving" : layout;
  const people = [...new Map(peers.map((p) => [p.uid, p])).values()];
  const shown = people.slice(0, 4);
  return (
    <>
      {(save === "saved" || save === "saving") && session?.doc && other !== "failed" && <span className="peer-saved" role="status">{save === "saved" ? "Tersimpan" : "Menyimpan..."}</span>}
      {save === "offline" && <span className="peer-note" role="status">Belum tersimpan di server, mencoba lagi. Aman di browser ini</span>}
      {save === "signedout" && <span className="peer-note" role="status">Belum tersimpan, sesi berakhir. <a href="/login?app=solarapp" target="_blank" rel="noreferrer">Masuk lagi</a></span>}
      {save === "denied" && <span className="peer-note" role="status">Tidak punya izin menyimpan</span>}
      {people.length > 0 && (
        <ul className="peers" aria-label={`${people.length} orang lain di proyek ini`}>
          {shown.map((p) => (
            <li key={p.uid}>
              <button type="button" style={{ background: peerColor(p) }} title={`${p.name}, di ${where(p.at)}`} aria-label={`${p.name}, di ${where(p.at)}`} onClick={() => p.at && onPick?.(p.at)}>
                {firstName(p.name).slice(0, 1).toUpperCase()}
              </button>
            </li>
          ))}
          {people.length > shown.length && <li><span title={people.slice(4).map((p) => p.name).join(", ")}>+{people.length - shown.length}</span></li>}
        </ul>
      )}
    </>
  );
}

interface CanvasProps {
  session: LayoutSession | null;
  /** Site millimetres to the coordinates of the group this is drawn in. */
  toX: (mm: number) => number;
  toY: (mm: number) => number;
  /** Outline of an object, in site millimetres, from its `kind/id` tag. */
  outline: (sel: string) => Array<{ x: number; y: number }> | null;
}

/** Other people's cursors and selections, drawn inside the canvas group. */
export function CanvasPeers({ session, toX, toY, outline }: CanvasProps) {
  const here = usePeers(session).filter((p) => p.at === "layout");
  const nodes = useRef(new Map<string, SVGGElement>());
  const place = useRef({ toX, toY });
  place.current = { toX, toY };
  const layer = useRef<SVGGElement>(null);
  const moving = here.some((p) => p.onCanvas);
  useEffect(() => {
    if (!session || !moving) return;
    let frame = 0;
    const draw = (now: number) => {
      const { toX, toY } = place.current;
      // Same size on screen at any zoom and window size.
      const size = 1 / (layer.current?.getScreenCTM()?.a || 1);
      nodes.current.forEach((g, cid) => {
        const at = session.tracks.get(cid)?.at(now);
        if (at) g.setAttribute("transform", `translate(${toX(at.x)} ${toY(at.y)}) scale(${size})`);
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [session, moving]);
  return (
    <g ref={layer} className="peer-layer" pointerEvents="none">
      {here.map((p) => {
        const pts = p.sel ? outline(p.sel) : null;
        return pts && <polygon key={`s${p.cid}`} className="peer-sel" points={pts.map((q) => `${toX(q.x)},${toY(q.y)}`).join(" ")} stroke={peerColor(p)} />;
      })}
      {here.filter((p) => p.onCanvas).slice(0, 12).map((p) => {
        const name = firstName(p.name).slice(0, 16);
        return (
          <g key={p.cid} ref={(el) => { if (el) nodes.current.set(p.cid, el); else nodes.current.delete(p.cid); }} transform="translate(-9999 -9999)">
            <g className="peer-cursor">
              <path d="M0 0 L0 13 L3.6 9.8 L6 15 L8.3 14 L6 9 L10.8 8.8 Z" fill={peerColor(p)} stroke="#0c100f" strokeWidth="1" />
              <rect x="10" y="13" rx="4" height="15" width={name.length * 6 + 10} fill={peerColor(p)} />
              <text x="15" y="24" fontSize="10" fontWeight="600" fill="#0c100f">{name}</text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** Screen position to site millimetres, exact at any window size, pan and zoom. */
export function toSite(group: RefObject<SVGGElement>, clientX: number, clientY: number, originX: number, originY: number, scale: number) {
  const m = group.current?.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: (p.x - originX) / scale, y: (p.y - originY) / scale };
}

/** Shown when edits that waited offline met newer work of somebody else. */
export function ClashBanner({ session }: { session: LayoutSession | null }) {
  const clash = useClash(session);
  if (!clash) return null;
  return (
    <div className="s2-clash" role="alert">
      {clash.live
        ? <p><b>Diubah juga oleh orang lain (atau di tab lain): {clash.names.join(", ")}.</b> Yang tampil sekarang versi terbaru, bukan isian Anda.</p>
        : <p><b>Diubah orang lain selama koneksi terputus: {clash.names.join(", ")}.</b> Yang tampil sekarang versi mereka. Perubahan Anda di bagian ini belum dipakai.</p>}
      <button type="button" className="s2-btn" onClick={() => session!.resolveClash(true)}>Pakai versi saya</button>
      <button type="button" className="s2-btn is-primary" onClick={() => session!.resolveClash(false)}>Biarkan versi mereka</button>
    </div>
  );
}
