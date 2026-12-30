import type { ComponentProps, ReactElement } from "react";
import { LayoutDashboard, Command } from "lucide-react";
import AdminStudio from "../AdminStudio";
import PVLayout from "../PVLayout";
import PVLayout3D from "../PVLayout3D";
import type { Project, SonusUser } from "../api";
import BatteryScreen from "./BatteryScreen";
import BoqScreen from "./BoqScreen";
import CalcScreen from "./CalcScreen";
import CalculatorScreen from "./CalculatorScreen";
import CatalogScreen from "./CatalogScreen";
import DeckScreen from "./DeckScreen";
import DrawingsScreen from "./DrawingsScreen";
import EconomicsScreen from "./EconomicsScreen";
import EnergyScreen from "./EnergyScreen";
import KajianScreen from "./KajianScreen";
import { CableScreen, ProtectionScreen, SldScreen, StringScreen } from "./ElectricalScreens";
import Home from "./Home";
import LoadScreen from "./LoadScreen";
import LocationScreen from "./LocationScreen";
import MountingScreen from "./MountingScreen";
import ReportScreen from "./ReportScreen";
import SettingsScreen from "./SettingsScreen";
import StringTestScreen from "./StringTestScreen";
import AsBuiltScreen from "./AsBuiltScreen";
import DroneScreen from "./DroneScreen";
import SurveyScreen from "./SurveyScreen";
import SiteDataScreen from "./SiteDataScreen";
import Tools from "./Tools";
import type { ModuleId } from "./steps";
import type { StudioData } from "./useStudioData";

export interface ScreenProps {
  active: ModuleId;
  lang: "id" | "en";
  data: StudioData;
  user: SonusUser;
  canEditCatalog: boolean;
  projects: Project[];
  loading: boolean;
  go: (m: ModuleId) => void;
  openProject: (p: Project) => void;
  startProject: (p: Project) => void;
  /** Puts a new project in the list without opening it. */
  addProject: (p: Project) => void;
  newProject: () => void;
  editProject: (p: Project) => void;
  removeProject: (p: Project) => void;
  /** Reads the list again, after the trash or the team changed it. */
  refreshProjects: () => void;
  /** The project was changed and stored by a screen. */
  onProject: (p: Project) => void;
  isAdmin: boolean;
  /** Where the project stands, for the drawing screens. */
  place: ComponentProps<typeof PVLayout>["place"];
  planScale: ComponentProps<typeof PVLayout>["planScale"];
}

/** The screen for a route. Every module has one: the compiler refuses a new module without it. */
export function screenFor(p: ScreenProps): ReactElement {
  const project = p.data.project;
  switch (p.active) {
    case "projects":
    case "dashboard": return <Home projects={p.projects} loading={p.loading} open={p.openProject} start={p.startProject} added={p.addProject} create={p.newProject} edit={p.editProject} remove={p.removeProject} refresh={p.refreshProjects} me={p.user.id} />;
    case "tray":
    case "breaker":
    case "tools": return <Tools data={p.data} />;
    case "layout": return <PVLayout key={project?.id ?? "unassigned"} lang={p.lang} userId={p.user.id} projectId={project?.id ?? null} projectName={project?.name ?? null}
      projectType={project ? (project.type === "Ground-mounted" ? "Ground-mounted" : "Rooftop") : null} place={p.place} onNavigateToReport={() => p.go("report")} go={p.go} planScale={p.planScale} />;
    case "layout3d": return <PVLayout3D key={project?.id ?? "unassigned"} lang={p.lang} userId={p.user.id} projectId={project?.id ?? null} projectName={project?.name ?? null} place={p.place} go={p.go} />;
    case "admin": return p.isAdmin ? <AdminStudio currentUserId={p.user.id} onOpenCatalog={() => p.go("components")} /> : <NotYet title="Admin Studio" onBack={() => p.go("dashboard")} />;
    case "components": return <CatalogScreen data={p.data} canEdit={p.canEditCatalog} go={p.go} />;
    case "settings": return <SettingsScreen user={p.user} refresh={p.refreshProjects} />;
    case "calculator": return <CalculatorScreen data={p.data} onProject={p.onProject} go={p.go} />;
    case "structure": return <LoadScreen data={p.data} go={p.go} />;
    case "energy": return <EnergyScreen data={p.data} go={p.go} />;
    case "location": return <LocationScreen data={p.data} onProject={p.onProject} edit={p.editProject} />;
    case "survey": return <SurveyScreen data={p.data} go={p.go} />;
    case "site": return <SiteDataScreen key={p.data.project?.id} data={p.data} go={p.go} />;
    case "cad": return <DrawingsScreen data={p.data} go={p.go} />;
    case "report": return <ReportScreen data={p.data} go={p.go} />;
    case "proposal": return <DeckScreen data={p.data} projects={p.projects} go={p.go} />;
    case "calc": return <CalcScreen key={p.data.project?.id} data={p.data} go={p.go} />;
    case "economics": return <EconomicsScreen data={p.data} go={p.go} />;
    case "boq": return <BoqScreen data={p.data} go={p.go} />;
    case "electrical":
    case "string": return <StringScreen data={p.data} go={p.go} />;
    case "cable": return <CableScreen data={p.data} go={p.go} />;
    case "protection": return <ProtectionScreen data={p.data} go={p.go} />;
    case "stringtest": return <StringTestScreen key={p.data.project?.id} data={p.data} go={p.go} person={p.user.name} />;
    case "drone": return <DroneScreen key={p.data.project?.id} data={p.data} go={p.go} person={p.user.name} />;
    case "asbuilt": return p.isAdmin ? <AsBuiltScreen key={p.data.project?.id} data={p.data} go={p.go} person={p.user.name} /> : <NotYet title="As-built" onBack={() => p.go("report")} />;
    case "battery": return <BatteryScreen key={p.data.project?.id} data={p.data} go={p.go} />;
    case "kajian": return <KajianScreen data={p.data} go={p.go} />;
    case "sld": return <SldScreen data={p.data} go={p.go} />;
    case "mounting": return <MountingScreen data={p.data} go={p.go} />;
  }
}

/** What an address shows to someone who may not open it. */
function NotYet({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <section className="module-workspace">
      <div className="module-page-heading">
        <div>
          <span className="eyebrow">MODUL ENGINEERING</span>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="canvas-panel">
        <div className="canvas-toolbar">
          <span><Command size={15} />{title}</span>
          <div><span>Metric (mm)</span></div>
        </div>
        <div className="canvas-empty">
          <h2>{title}</h2>
          <p>Modul sedang dipersiapkan.</p>
          <button className="secondary-button" onClick={onBack}>
            <LayoutDashboard size={16} />Kembali ke Dasbor
          </button>
        </div>
      </div>
    </section>
  );
}
