import { useState } from "react";
import { PackageOpen } from "lucide-react";
import { getCurrentUser } from "../api";
import { designFileUrl } from "../engine/client";
import { designKey } from "../engine/designKey";
import type { ModuleId } from "./steps";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

/** 3D scene, modules and weather of the last run, for a second opinion in other simulation software. */
export default function SimPackage({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = data.engineDesignId, old = !!data.engineResult && data.engineResult.design_key !== designKey(data.layout);
  // The package has to hold the weather and equipment of this run, not those of the project in general.
  const run = data.engineResult?.simulation_id;
  const get = async () => {
    setBusy(true); setNote(null);
    try {
      const r = await fetch(designFileUrl(id!, `pvsyst.zip${run ? `?simulation_id=${encodeURIComponent(run)}` : ""}`), { credentials: "same-origin" }).catch(() => null), type = r?.headers.get("content-type") ?? "";
      if (!r?.ok || !type.includes("zip")) throw new Error(((await r?.json().catch(() => null)) as any)?.message ?? "Paket belum bisa dibuat. Coba lagi beberapa saat.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob()); a.download = `Paket simulasi ${data.project?.name ?? ""}.zip`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ");
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setNote({ text: "Terunduh. Cara impornya ada di berkas README di dalam paket." });
    } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  // The package comes from the full engine, which an account from outside cannot run.
  if (!id && getCurrentUser().accountType === "external") return null;
  return (
    <Section title="Untuk software simulasi lain">
      {id ? <button type="button" className="s2-btn is-wide" disabled={busy} onClick={() => void get()}><PackageOpen size={14} aria-hidden="true" />{busy ? "Menyiapkan" : "Geometri 3D dan cuaca, ZIP"}</button>
        : <button type="button" className="s2-btn is-wide" onClick={() => go("calc")}>Jalankan Hitung dulu</button>}
      <p className="s2-note">{old ? "Layout berubah setelah Hitung terakhir. Isinya desain yang lama, jadi hitung ulang dulu. " : ""}Impornya belum diverifikasi di software berlisensi. Periksa jumlah modul, arah dan kemiringan setelah diimpor.</p>
      {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>}
    </Section>
  );
}
