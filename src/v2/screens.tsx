import type { ReactNode } from "react";
import type { Project } from "../api";
import BoqScreen from "./BoqScreen";
import DrawingsScreen from "./DrawingsScreen";
import EconomicsScreen from "./EconomicsScreen";
import EnergyScreen from "./EnergyScreen";
import { CableScreen, ProtectionScreen, SldScreen, StringScreen } from "./ElectricalScreens";
import Home from "./Home";
import LocationScreen from "./LocationScreen";
import MountingScreen from "./MountingScreen";
import ReportScreen from "./ReportScreen";
import SurveyScreen from "./SurveyScreen";
import Tools from "./Tools";
import type { ModuleId } from "./steps";
import type { StudioData } from "./useStudioData";

export interface ScreenProps {
  active: ModuleId;
  lang: "id" | "en";
  data: StudioData;
  projects: Project[];
  loading: boolean;
  go: (m: ModuleId) => void;
  openProject: (p: Project) => void;
  newProject: () => void;
  editProject: (p: Project) => void;
  removeProject: (p: Project) => void;
  /** The project was changed and stored by a screen. */
  onProject: (p: Project) => void;
}

/** The v2 screen for a route, or null when the existing module should render inside the v2 frame. */
export function v2Screen(p: ScreenProps): ReactNode {
  switch (p.active) {
    case "dashboard": return <Home projects={p.projects} loading={p.loading} open={p.openProject} create={p.newProject} edit={p.editProject} remove={p.removeProject} />;
    case "tools": return <Tools lang={p.lang} />;
    case "energy": return <EnergyScreen data={p.data} go={p.go} />;
    case "location": return <LocationScreen data={p.data} onProject={p.onProject} edit={p.editProject} />;
    case "survey": return <SurveyScreen data={p.data} go={p.go} />;
    case "cad": return <DrawingsScreen data={p.data} go={p.go} />;
    case "report": return <ReportScreen data={p.data} go={p.go} />;
    case "economics": return <EconomicsScreen data={p.data} go={p.go} />;
    case "boq": return <BoqScreen data={p.data} go={p.go} />;
    case "string": return <StringScreen data={p.data} go={p.go} />;
    case "cable": return <CableScreen data={p.data} go={p.go} />;
    case "protection": return <ProtectionScreen data={p.data} go={p.go} />;
    case "sld": return <SldScreen data={p.data} go={p.go} />;
    // Ground mounting needs posts and foundations, which the existing calculator covers.
    case "mounting": return p.data.design.ground ? null : <MountingScreen data={p.data} go={p.go} />;
    default: return null;
  }
}
