// The roof type asked inside the message that needs it. It writes the same field as Survey; nothing is chosen for anyone.
import { useEffect, useState } from "react";
import { LAYOUT_SAVED_EVENT } from "../api";
import { useLayoutSession } from "../collab/session";
import { ROOF_TYPES, unknownSlopes } from "../pv/roofPlanes";

export const roofTypeOf = (doc: any): string => doc?.settings?.survey?.roofType ?? "";
/** The document with this roof type, or without one. */
export function withRoofType(doc: any, type: string): any {
  const { roofType: _old, ...survey } = doc.settings?.survey ?? {};
  return { ...doc, settings: { ...doc.settings, survey: type ? { ...survey, roofType: type } : survey } };
}

/** The last answer given in a message, per project, so it can be taken back once the message is gone. */
const given = new Map<string, { before: string; after: string }>();

function useDoc(projectId: string | null) {
  const session = useLayoutSession(projectId);
  const [doc, setDoc] = useState<any>(null);
  useEffect(() => {
    if (!session) return;
    const read = () => setDoc(session.doc);
    void session.open().then(read);
    window.addEventListener(LAYOUT_SAVED_EVENT, read);
    const stop = session.watch(read);
    return () => { window.removeEventListener(LAYOUT_SAVED_EVENT, read); stop(); };
  }, [session]);
  return { session, doc };
}

export default function RoofTypeAsk({ projectId, message, className }: { projectId: string | null; message?: string; className?: string }) {
  const { session, doc } = useDoc(projectId);
  const [failed, setFailed] = useState(false);
  if (!projectId || !session || !doc || !unknownSlopes(doc, doc.settings?.system === "Ground-mounted").length) return null;
  const now = roofTypeOf(doc);
  const pick = async (type: string) => {
    given.set(projectId, { before: now, after: type });
    setFailed(!(await session.patch((d: any) => withRoofType(d, type))));
  };
  return (
    <div className={className}>
      {message && <b>{message}</b>}
      <label className="s2-field"><span>Jenis atap</span>
        <select className="s2-select" value={now} onChange={(e) => void pick(e.target.value)}>
          <option value="">Pilih jenis atap</option>
          {[...new Set([...ROOF_TYPES, ...(now ? [now] : [])])].map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      {now && <p className="s2-note">Kemiringan segmen juga perlu diisi di Layout.</p>}
      {failed && <p className="s2-note" role="alert">Belum tersimpan. Mencoba lagi otomatis.</p>}
    </div>
  );
}

/** Takes the answer back while it is still the stored one. */
export function RoofTypeUndo({ projectId }: { projectId: string | null }) {
  const { session, doc } = useDoc(projectId);
  const last = projectId ? given.get(projectId) : undefined;
  if (!session || !doc || !last?.after || roofTypeOf(doc) !== last.after) return null;
  return <div className="s2-foot-roof" role="status">Jenis atap: {last.after}. <button type="button" className="s2-link" onClick={() => void session.patch((d: any) => withRoofType(d, last.before))}>Urungkan</button></div>;
}
