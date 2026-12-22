import { Fragment } from "react";
import { ArrowRight, Check, ChevronDown, CircleCheck, FileText, LoaderCircle, Plus, TriangleAlert } from "lucide-react";
import type { Project, SonusUser } from "../api";
import { PeerAvatars } from "../collab/Peers";
import { switchUi } from "./flag";
import { dateTime, num } from "./format";
import { STEPS, TOP_NAV, nextStep, stepOf, type ModuleId, type StepId } from "./steps";
import { Menu } from "./ui";
import type { StudioData } from "./useStudioData";

interface Props {
  active: ModuleId;
  project: Project | null;
  projects: Project[];
  user: SonusUser;
  isAdmin: boolean;
  data: StudioData;
  go: (m: ModuleId) => void;
  openProject: (p: Project) => void;
  newProject: () => void;
  editProject: (p: Project) => void;
}

/** A step is done when its result exists, not when its tab was visited. */
export const stepDone = (d: StudioData): Record<StepId, boolean> => ({
  lokasi: !!d.design.coords,
  layout: d.design.modules > 0,
  listrik: !!d.design.solution && d.design.inverterChosen && d.design.solution.overallStatus !== "fail",
  hasil: !!d.energy,
});

const tabOf = (at: string | null) => STEPS.flatMap((s) => s.tabs).find((t) => t.id === at);
const placeName = (at: string | null) => tabOf(at)?.label ?? "proyek ini";

const TYPE = { Rooftop: "Rooftop", "Ground-mounted": "Ground-mount", Carport: "Carport" } as const;

export function Header({ active, project, projects, user, isAdmin, data, go, openProject, newProject, editProject }: Props) {
  const step = project ? stepOf(active) : null;
  const done = stepDone(data);
  const next = nextStep(active);
  const account = (
    <Menu align="right" label="Akun" button={<span className="s2-avatar">{user.name.slice(0, 1).toUpperCase()}</span>}>
      <div className="s2-menu-note"><b>{user.name}</b>{user.email}</div>
      <button type="button" onClick={() => switchUi("v1")}>Pakai tampilan lama</button>
      <form method="post" action="/logout"><button type="submit">Keluar</button></form>
    </Menu>
  );
  return (
    <header className="s2-header">
      <button type="button" className="s2-logo" onClick={() => go("dashboard")} aria-label="Semua proyek">
        <img src="/static/apps/solar-studio/brand/sonus-studio-logo.svg" alt="" width={28} height={28} />
        {!step && <span>SONUS <b>STUDIO</b></span>}
      </button>
      {step && project ? (
        <>
          <Menu label={`Proyek ${project.name}`} button={<><strong>{project.name}</strong><ChevronDown size={14} aria-hidden="true" /></>}>
            <button type="button" onClick={() => editProject(project)}>Ubah info proyek</button>
            <hr />
            {projects.filter((p) => p.id !== project.id).slice(0, 12).map((p) => <button type="button" key={p.id} onClick={() => openProject(p)}>{p.name}</button>)}
            <hr />
            <button type="button" onClick={() => go("dashboard")}>Semua proyek</button>
          </Menu>
          <span className="s2-chip">{TYPE[project.type]} {(project.connection_type ?? "On-Grid").toLowerCase()}</span>
          <nav className="s2-steps" aria-label="Langkah proyek">
            {STEPS.map((s, i) => {
              const on = s.id === step.id;
              return (
                <Fragment key={s.id}>
                  {i > 0 && <span className="s2-steps-line" aria-hidden="true" />}
                  <button type="button" className={on ? "is-on" : done[s.id] ? "is-done" : undefined} aria-current={on ? "step" : undefined} onClick={() => go(s.tabs[0].id)}>
                    <i>{!on && done[s.id] ? <Check size={12} aria-label="selesai" /> : i + 1}</i><span>{s.label}</span>
                  </button>
                </Fragment>
              );
            })}
          </nav>
          <div className="s2-header-end">
            <PeerAvatars session={data.session} where={placeName} onPick={(at) => { const m = tabOf(at); if (m) go(m.id); }} />
            {account}
            {next
              ? <button type="button" className="s2-btn is-primary" onClick={() => go(next.tabs[0].id)}>Lanjut ke {next.label}<ArrowRight size={14} aria-hidden="true" /></button>
              : active !== "report" && <button type="button" className="s2-btn is-primary" onClick={() => go("report")}>Buat laporan<FileText size={14} aria-hidden="true" /></button>}
          </div>
        </>
      ) : (
        <>
          <nav className="s2-topnav" aria-label="Menu utama">
            {TOP_NAV.filter((t) => t.id !== "admin" || isAdmin).map((t) => (
              <button type="button" key={t.id} aria-current={active === t.id ? "page" : undefined} className={active === t.id ? "is-on" : undefined} onClick={() => go(t.id)}>{t.label}</button>
            ))}
          </nav>
          <div className="s2-header-end">
            <button type="button" className="s2-btn is-primary" onClick={newProject}>Proyek baru<Plus size={14} aria-hidden="true" /></button>
            {account}
          </div>
        </>
      )}
    </header>
  );
}

export function Tabs({ active, go }: { active: ModuleId; go: (m: ModuleId) => void }) {
  const step = stepOf(active);
  if (!step) return null;
  return (
    <nav className="s2-tabs" aria-label={`Bagian ${step.label}`}>
      {step.tabs.map((t) => <button type="button" key={t.id} aria-current={t.id === active ? "page" : undefined} className={t.id === active ? "is-on" : undefined} onClick={() => go(t.id)}>{t.label}</button>)}
    </nav>
  );
}

const Cell = ({ label, value, unit }: { label: string; value: string; unit?: string }) => (
  <div className="s2-foot-cell"><span>{label}</span><b key={value} className="s2-tick">{value}</b>{unit && <i>{unit}</i>}</div>
);

export function Footer({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, energy: e, energyStatus, warnings } = data;
  const busy = energyStatus === "loading" || data.layoutStatus === "loading";
  const old = busy && e ? "≈ " : "";
  return (
    <footer className="s2-footer" aria-label="Ringkasan desain">
      <Cell label="Modul" value={d.modules ? num(d.modules) : "-"} />
      <Cell label="DC" value={num(d.dcKwp, 1)} unit="kWp" />
      <Cell label="AC" value={num(d.solution?.acNameplateKw, 1)} unit="kW" />
      <Cell label="Energi P50" value={old + num(e ? e.p50Kwh / 1000 : null, 1)} unit="MWh/thn" />
      <Cell label="Yield" value={old + num(e?.specificYield, e?.source === "engine" ? 1 : 0)} unit="kWh/kWp" />
      <Cell label="PR" value={old + num(e?.prPct, 1)} unit="%" />
      {warnings.length > 0 && <button type="button" className="s2-foot-cell is-warn" onClick={() => go("energy")}><TriangleAlert size={14} aria-hidden="true" />{warnings.length} perlu data</button>}
      <div className="s2-foot-end" role="status">
        {busy ? <><LoaderCircle size={14} className="s2-spin" aria-hidden="true" />Menghitung</>
          : energyStatus === "error" ? <><TriangleAlert size={14} aria-hidden="true" />Simulasi gagal<button type="button" className="s2-link" onClick={data.retry}>Coba lagi</button></>
          : e ? <><CircleCheck size={14} aria-hidden="true" />{e.engineLabel}{e.ranAt ? `, ${dateTime(e.ranAt)}` : `, ${e.weather}`}</>
          : "Belum dihitung"}
      </div>
    </footer>
  );
}
