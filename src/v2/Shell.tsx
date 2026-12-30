import { conversionOf } from "./mlpe";
import { Fragment, useState } from "react";
import { ArrowRight, BadgeCheck, ChevronDown, CircleCheck, FileText, LoaderCircle, Plus, TriangleAlert } from "lucide-react";
import type { Project, SonusUser } from "../api";
import { PeerAvatars } from "../collab/Peers";
import { PROJECT_TYPE, dateTime, num } from "./format";
import { stepInfo, withApproval, type Approval, type StepState, openLabel } from "./approval";
import { STEPS, TOP_NAV, nextStep, stepOf, type ModuleId, type StepId } from "./steps";
import { useAccount } from "./account";
import { Avatar, LevelIcon, Menu, WarningList } from "./ui";
import { LEVELS, countLabel, ofLevel } from "./warnings";
import { useTabBadges, type Badge } from "./badges";
import { Finder } from "./Finder";
import { KeyList } from "./KeyList";
import { DualButton } from "./Dual";
import type { StudioData } from "./useStudioData";
import { RoofTypeUndo } from "./RoofTypeAsk";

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

const STATE: Record<StepState, string> = { empty: "belum diisi", filled: "terisi, belum disetujui", approved: "disetujui", changed: "berubah sejak disetujui" };
const day = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

const tabOf = (at: string | null) => STEPS.flatMap((s) => s.tabs).find((t) => t.id === at);
const placeName = (at: string | null) => tabOf(at)?.label ?? "proyek ini";


export function Header({ active, project, projects, user, isAdmin, data, go, openProject, newProject, editProject }: Props) {
  const step = project ? stepOf(active) : null;
  const info = stepInfo(data);
  const next = nextStep(active);
  const me = useAccount();
  const account = (
    <Menu align="right" label="Akun" button={<Avatar name={user.name} src={me?.user.avatar} />}>
      <div className="s2-menu-note"><b>{user.name}</b>{user.email}{me?.org && <><br />{me.org.name}</>}</div>
      <button type="button" onClick={() => go("settings")}>Pengaturan akun</button>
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
          <span className="s2-chip">{PROJECT_TYPE[project.type]}, {(project.connection_type ?? "On-Grid").toLowerCase()}</span>
          <nav className="s2-steps" aria-label="Langkah proyek">
            {STEPS.map((s, i) => {
              const on = s.id === step.id;
              return (
                <Fragment key={s.id}>
                  {i > 0 && <span className="s2-steps-line" aria-hidden="true" />}
                  <button type="button" className={`${on ? "is-on" : ""} is-${info[s.id].state}`} title={`${s.label}: ${[STATE[info[s.id].state], openLabel(info[s.id].open)].filter(Boolean).join(", ")}`} aria-current={on ? "step" : undefined} onClick={() => go(s.tabs[0].id)}>
                    <i>{info[s.id].state === "approved" && !on ? <BadgeCheck size={14} aria-hidden="true" /> : i + 1}</i><span>{s.label}</span><span className="s2-sr">, {STATE[info[s.id].state]}</span>
                  </button>
                </Fragment>
              );
            })}
          </nav>
          <div className="s2-header-end">
            <PeerAvatars session={data.session} where={placeName} onPick={(at) => { const m = tabOf(at); if (m) go(m.id); }} />
            <Finder active={active} inProject={!!(step && project)} go={go} /><KeyList />
            {account}
            {next
              ? <button type="button" className="s2-btn is-primary" onClick={() => go(next.tabs[0].id)}>Lanjut ke {next.label}<ArrowRight size={14} aria-hidden="true" /></button>
              : active !== "proposal" && <button type="button" className="s2-btn is-primary" onClick={() => go("proposal")}>Buat proposal<FileText size={14} aria-hidden="true" /></button>}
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
            <Finder active={active} inProject={!!(step && project)} go={go} /><KeyList />
            {account}
          </div>
        </>
      )}
    </header>
  );
}

/** Filled in and approved are two things: numbers can exist without anybody having looked at them. */
function StepApproval({ step, data, user }: { step: StepId; data: StudioData; user: SonusUser }) {
  const [failed, setFailed] = useState(false);
  const { state, approval, key, open } = stepInfo(data)[step];
  if (data.layoutStatus !== "ok" || !data.session) return null;
  const save = async (a: Approval | null) => setFailed(!(await data.session!.patch((doc) => withApproval(doc as any, step, a) as any)));
  const approve = () => void save({ by: user.name, at: new Date().toISOString(), key });
  // Out of limits stands apart and last, next to the button that would approve it.
  const over = openLabel(ofLevel(open, "limit")), rest = openLabel(open.filter((w) => w.level !== "limit")), missing = rest ? `, ${rest}` : "";
  return (
    <div className="s2-approval" role="status">
      {failed ? <span className="is-error">Belum tersimpan. Coba lagi.</span>
        : state === "empty" ? <span>Belum lengkap{missing}</span>
        : state === "filled" ? <span>Terisi, belum disetujui{missing}</span>
        : state === "changed" ? <span className="is-warn">Berubah sejak disetujui {approval!.by}, {day(approval!.at)}</span>
        : <span><BadgeCheck size={14} aria-hidden="true" />Disetujui {approval!.by}, {day(approval!.at)}{missing}</span>}
      {over && <span className="s2-level is-limit"><LevelIcon level="limit" />{over}</span>}
      {/* Without a known person there is nobody to put on the approval. */}
      {user.id !== "guest" && (state === "filled" || state === "changed") && <button type="button" className="s2-link" onClick={approve}>{state === "changed" ? "Setujui lagi" : "Setujui"}</button>}
      {user.id !== "guest" && approval && <button type="button" className="s2-link" onClick={() => void save(null)}>Batalkan</button>}
    </div>
  );
}

/** The number is drawn; its meaning is read out and shown on hover. */
function TabBadge({ b }: { b: Badge }) {
  const mark = (kind: "limit" | "missing" | "progress", shown: string, said: string) => (
    <span className={`s2-badge is-${kind}`} title={said}>{kind === "limit" && <LevelIcon level="limit" size={10} />}<span aria-hidden="true">{shown}</span><span className="s2-sr">, {said}</span></span>
  );
  return <>
    {!!b.limit && mark("limit", String(b.limit), `${b.limit} di luar batas`)}
    {!!b.missing && mark("missing", String(b.missing), `${b.missing} ${b.missingText ?? "isian kurang"}`)}
    {b.progress && mark("progress", `${b.progress.done}/${b.progress.total}`, `${b.progress.done} dari ${b.progress.total} isian`)}
  </>;
}

export function Tabs({ active, go, data, user, isAdmin = false }: { active: ModuleId; go: (m: ModuleId) => void; data: StudioData; user: SonusUser; isAdmin?: boolean }) {
  const step = stepOf(active);
  const badges = useTabBadges(data, step?.id ?? null, active);
  if (!step) return null;
  return (
    <nav className="s2-tabs" aria-label={`Bagian ${step.label}`}>
      {step.tabs.filter((t) => t.id !== "asbuilt" || isAdmin).map((t) => (
        <Fragment key={t.id}>
          {t.sep && <span className="s2-tab-sep" aria-hidden="true" />}
          <button type="button" aria-current={t.id === active ? "page" : undefined} className={t.id === active ? "is-on" : undefined} onClick={() => go(t.id)}>{t.label}{badges[t.id] && <TabBadge b={badges[t.id]!} />}</button>
        </Fragment>
      ))}
      <StepApproval key={step.id} step={step.id} data={data} user={user} />
      <DualButton active={active} />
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
      <div className="s2-foot-cells">
      <Cell label="Modul" value={d.modules ? num(d.modules) : "-"} />
      <Cell label="DC" value={num(d.dcKwp, 1)} unit="kWp" />
      <Cell label="AC" value={num(d.solution?.acNameplateKw ?? d.micro?.acKw, 1)} unit="kW" />
      <Cell label="Energi P50" value={old + num(e ? e.p50Kwh / 1000 : null, 1)} unit="MWh/thn" />
      <Cell label="Yield" value={old + num(e?.specificYield, e?.source === "engine" ? 1 : 0)} unit="kWh/kWp" />
      <Cell label="PR" value={old + num(e?.prPct, 1)} unit="%" />
      </div>
      {warnings.length > 0 && <div className="s2-foot-warn">{LEVELS.map(({ id }) => {
        const list = ofLevel(warnings, id);
        return list.length ? <div key={id} className={`is-${id}`}><Menu label={countLabel(list)} button={<><LevelIcon level={id} /><span className="s2-foot-long">{countLabel(list)}</span><span className="s2-foot-short" aria-hidden="true">{countLabel(list).split(" ").slice(0, 2).join(" ")}</span></>}><WarningList items={list} go={go} /></Menu></div> : null;
      })}</div>}
      <RoofTypeUndo projectId={data.project?.id ?? null} />
      <div className="s2-foot-end" role="status">
        {busy ? <><LoaderCircle size={14} className="s2-spin" aria-hidden="true" />Menghitung</>
          : energyStatus === "error" ? <><TriangleAlert size={14} aria-hidden="true" />Simulasi gagal<button type="button" className="s2-link" onClick={data.retry}>Coba lagi</button></>
          : e ? <><CircleCheck size={14} aria-hidden="true" />{e.engineLabel}{e.ranAt ? `, ${dateTime(e.ranAt)}` : `, ${e.weather}`}</>
          : conversionOf(d).kind === "unknown" ? "Isi datasheet untuk energi" : "Belum dihitung"}
      </div>
    </footer>
  );
}
