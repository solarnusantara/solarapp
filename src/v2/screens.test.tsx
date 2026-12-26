import { describe, expect, it } from "vitest";
import AdminStudio from "../AdminStudio";
import type { Project, SonusUser } from "../api";
import PVLayout from "../PVLayout";
import PVLayout3D from "../PVLayout3D";
import AsBuiltScreen from "./AsBuiltScreen";
import BatteryScreen from "./BatteryScreen";
import BoqScreen from "./BoqScreen";
import CalcScreen from "./CalcScreen";
import CalculatorScreen from "./CalculatorScreen";
import CatalogScreen from "./CatalogScreen";
import DeckScreen from "./DeckScreen";
import DrawingsScreen from "./DrawingsScreen";
import DroneScreen from "./DroneScreen";
import EconomicsScreen from "./EconomicsScreen";
import { CableScreen, ProtectionScreen, SldScreen, StringScreen } from "./ElectricalScreens";
import KajianScreen from "./KajianScreen";
import EnergyScreen from "./EnergyScreen";
import Home from "./Home";
import LoadScreen from "./LoadScreen";
import LocationScreen from "./LocationScreen";
import MountingScreen from "./MountingScreen";
import ReportScreen from "./ReportScreen";
import { screenFor, type ScreenProps } from "./screens";
import SettingsScreen from "./SettingsScreen";
import SiteDataScreen from "./SiteDataScreen";
import { moduleFor, STEPS, TOP_NAV, type ModuleId } from "./steps";
import StringTestScreen from "./StringTestScreen";
import SurveyScreen from "./SurveyScreen";
import Tools from "./Tools";

// One row for every module: the compiler refuses the table when a module is added without one.
const SHOWS: Record<ModuleId, unknown> = {
  dashboard: Home, projects: Home, components: CatalogScreen, tools: Tools, tray: Tools, breaker: Tools, settings: SettingsScreen, admin: AdminStudio,
  location: LocationScreen, survey: SurveyScreen, site: SiteDataScreen, calculator: CalculatorScreen,
  layout: PVLayout, drone: DroneScreen, layout3d: PVLayout3D, mounting: MountingScreen, structure: LoadScreen,
  string: StringScreen, electrical: StringScreen, battery: BatteryScreen, cable: CableScreen, protection: ProtectionScreen, sld: SldScreen, kajian: KajianScreen, stringtest: StringTestScreen,
  energy: EnergyScreen, economics: EconomicsScreen, boq: BoqScreen, cad: DrawingsScreen, asbuilt: AsBuiltScreen, report: ReportScreen, proposal: DeckScreen, calc: CalcScreen,
};
const modules = Object.keys(SHOWS) as ModuleId[];
const project: Project = { id: "p", name: "Uji", type: "Rooftop", capacity: 100, status: "Planning", updated: "" };
const who: Array<[string, SonusUser, boolean]> = [
  ["signed in", { id: "u", name: "A", email: "a@example.com", role: "engineer", accountType: "internal" }, false],
  ["external", { id: "x", name: "B", email: "b@example.com", role: "user", accountType: "external" }, false],
  ["admin", { id: "a", name: "C", email: "c@example.com", role: "admin", accountType: "internal" }, true],
];
const none = () => {};
const props = (active: ModuleId, user: SonusUser, isAdmin: boolean, p: Project | null): ScreenProps => ({
  active, user, isAdmin, lang: "id", data: { project: p } as ScreenProps["data"], canEditCatalog: isAdmin, projects: p ? [p] : [], loading: false, place: null,
  planScale: none as never, go: none, openProject: none, startProject: none, addProject: none, newProject: none, editProject: none, removeProject: none, refreshProjects: none, onProject: none,
});

describe("every module opens a screen", () => {
  it("covers each tab and each entry of the top bar", () => {
    const shown = [...STEPS.flatMap((s) => s.tabs), ...TOP_NAV].map((t) => t.id);
    expect(modules).toEqual(expect.arrayContaining(shown));
  });
  for (const [kind, user, isAdmin] of who) for (const p of [project, null]) it(`${kind}, ${p ? "with" : "without"} a project`, () => {
    for (const m of modules) {
      const shows = screenFor(props(m, user, isAdmin, p));
      if (m === "admin" && !isAdmin) expect((shows.type as { name: string }).name, m).toBe("NotYet");
      else expect(shows.type, m).toBe(SHOWS[m]);
      // An old address is renamed to the screen that shows the same thing.
      expect(screenFor(props(moduleFor(m), user, isAdmin, p)).type, m).toBe(shows.type);
    }
  });
});
