import type { ReactNode } from "react";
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
}

/** The v2 screen for a route, or null when the existing module should render inside the v2 frame. */
export function v2Screen(p: ScreenProps): ReactNode {
  switch (p.active) {
    case "dashboard": return <Home projects={p.projects} loading={p.loading} open={p.openProject} start={p.startProject} added={p.addProject} create={p.newProject} edit={p.editProject} remove={p.removeProject} refresh={p.refreshProjects} me={p.user.id} />;
    case "tools": return <Tools data={p.data} />;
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
    case "string": return <StringScreen data={p.data} go={p.go} />;
    case "cable": return <CableScreen data={p.data} go={p.go} />;
    case "protection": return <ProtectionScreen data={p.data} go={p.go} />;
    case "stringtest": return <StringTestScreen key={p.data.project?.id} data={p.data} go={p.go} person={p.user.name} />;
    case "drone": return <DroneScreen key={p.data.project?.id} data={p.data} go={p.go} person={p.user.name} />;
    case "asbuilt": return <AsBuiltScreen key={p.data.project?.id} data={p.data} go={p.go} person={p.user.name} />;
    case "battery": return <BatteryScreen key={p.data.project?.id} data={p.data} go={p.go} />;
    case "sld": return <SldScreen data={p.data} go={p.go} />;
    case "mounting": return <MountingScreen data={p.data} go={p.go} />;
    default: return null;
  }
}
