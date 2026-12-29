// The slides of the client proposal, 1440 x 810 px, the same on screen and in print.
import type { CSSProperties, ReactNode } from "react";
import type { SavedLayout } from "../engine/layoutStore";
import { PAPER_CSS, PlanDrawing } from "./DrawingsScreen";
import type { Brand } from "./account";
import type { DeckFacts, DeckMeta } from "./deck";
import type { Plan, Rect } from "./drawings";
import { DASH, num } from "./format";
import type { TableSection } from "./ground";
import { SiteMap } from "./reportPages";
import { Box, Pic, T } from "./DeckElements";
import SectionDrawing, { sectionSize } from "./SectionDrawing";

/** Company pictures and fonts. They live in the private ERP repo, because this one is public. */
const ASSETS = "/static/studio-deck/";
/** JPEG, because a browser writes any other format into the PDF without compression: 25 MB instead of 3. */
const pic = (name: string) => `${ASSETS}${name}.jpg`;
const FONTS = ([[300, "normal"], [400, "normal"], [500, "normal"], [600, "normal"], [700, "normal"], [700, "italic"]] as const)
  .map(([w, s]) => `@font-face{font-family:"Deck Poppins";font-weight:${w};font-style:${s};font-display:block;src:url(${ASSETS}fonts/poppins-${w}-${s}.woff2) format("woff2")}`).join("");

export const DECK_CSS = `${FONTS}
.dk{box-sizing:border-box;position:relative;width:1440px;height:810px;overflow:hidden;background:#fff;color:#000;font:400 20px/1.35 "Deck Poppins",Arial,sans-serif;text-align:left}
.dk *{box-sizing:border-box}.dk h1,.dk h2,.dk p,.dk ul,.dk dl,.dk dd{margin:0;padding:0;font:inherit;letter-spacing:inherit;color:inherit}.dk b{font-weight:700}.dk img{display:block;max-width:none}
.dk .at{position:absolute}.dk .t p{min-height:1em}.dk .li p{position:relative}.dk .li p::before{content:"";position:absolute;left:-.85em;top:.55em;width:.3em;height:.3em;border-radius:50%;background:currentColor}.dk .li .deep{margin-left:1.5em}.dk .li .deep::before{background:none;border:1px solid currentColor}.dk .fill{width:100%;height:100%;object-fit:cover}
.dk .bar{position:absolute;left:0;bottom:0;width:529px;height:60px;background:#004772;clip-path:polygon(0 0,94% 0,100% 100%,0 100%)}.dk .block{position:absolute;right:0;bottom:0;width:81px;height:60px;background:#004772}
.dk .panel{width:100%;height:100%;position:relative;overflow:hidden;border:2px solid #d9d9d9;border-radius:8px;background:#fff}.dk .panel>b{display:block;padding:10px 12px 0;text-align:center;font-size:14px;line-height:1.35;font-weight:600}
.dk .panel svg,.dk .panel img{position:absolute;left:0;bottom:0;width:100%}.dk .map svg{display:block;width:100%!important;height:100%!important;margin:0!important}
${PAPER_CSS}
.dk .dw text{font-family:"Deck Poppins",Arial,sans-serif}.dk .dw .m{fill:#2f4f7f;stroke:#dbe6f5;stroke-width:.1}.dk .plan :is(.s,.b){display:none}.dk .plan .k{stroke:#c9b28a;fill:#f3ead8;stroke-dasharray:none}`;

export interface DeckContext {
  /** The company that sends it; `null` for Solar Nusantara, with its own pictures and texts. */ brand: Brand | null;
  facts: DeckFacts; deck: DeckMeta; docNo: string; layout: SavedLayout; ground: boolean; modules: number; dcKwp: number | null;
  /** Satellite picture without the design on it. */ satellite: string | null;
  /** The picture on "Preview location": a photo, the 3D view, or null for the map with the layout. */ site: string | null;
  view: string | null; plan: Plan; section: TableSection | null; valueIdr: number | null;
  /** The designed battery, with numbers only when they are computed for this design. */ battery?: { slide: Array<[string, string]>; ready: boolean; period: string } | null;
}
export interface Slide { key: string; title: string; body: ReactNode }
/** Slides that always stay. */
export const FIXED = new Set(["cover", "project", "data", "price", "thanks"]);

const NAVY = "#004772", BLUE = "#004aad";
// Plain functions, not components: `elementsOf` reads the names straight from what they return.
const logo = (b: Brand | null, left = 1285, top = 25) => (b && !b.logo ? null : <Pic id="logo" name="Logo" at={[left, top, 100, 100]} src={b?.logo ?? pic("logo")} fit="contain" />);
const foot = (b: Brand | null) => <><i className="bar" /><i className="block" /><T id="web" at={[1144, 768, 200]} text={b ? b.website : "solar-nusantara.id"} style={{ textAlign: "right", fontSize: 16, color: NAVY }} /></>;
const mid = (b: Brand | null, text = "sonushub.id") => <T id="web" at={[520, 754, 400]} text={b ? b.website : text} style={{ textAlign: "center", fontSize: 11, letterSpacing: .8, color: "#737373" }} />;
const heading = (text: string, style?: CSSProperties, live?: boolean) => <T id="title" at={[84, 80, 1180]} text={text} live={live} style={{ fontSize: 44, lineHeight: 1.2, fontWeight: 700, ...style }} />;
const sub = (text: string, live?: boolean) => <T id="sub" at={[86, 130, 1180]} text={text} live={live} style={live ? { fontSize: 19, letterSpacing: 1.6, color: "#545454" } : { fontSize: 17, letterSpacing: 4.5, fontWeight: 300 }} />;
const shape = (left: number, top: number, width: number, height: number, background: string, radius = 0) => <div key={`${left}-${top}`} className="at" style={{ left, top, width, height, background, borderRadius: radius }} />;

type Photo = [file: string, left: number, top: number, width: number, height: number];
/** Text over a photo or card: place, then size and weight of each line. */
interface Label { at: [number, number, number]; text: string; size: number; weight?: number }
interface Portfolio { key: string; title: string; heading: string; sub: string; web: string; cards: Array<[number, number, number, number]>; color: string; photos: Photo[]; labels: Label[]; shade?: boolean }
const caption = (left: number, top: number, name: string, power: string, size: number): Label => ({ at: [left, top, 420], text: `${name}\n**${power}**`, size, weight: 200 });
const card = (left: number, top: number, name: string, where: string, power: string): Label[] => [{ at: [left, top, 200], text: name, size: 16, weight: 500 }, { at: [left, top + 25, 200], text: where, size: 11 }, { at: [left, top + 40, 220], text: `**${power}**`, size: 24 }];
const SKY = "#bfe6ff";
const PORTFOLIO: Portfolio[] = [
  { key: "portfolio-1", title: "Portofolio pabrik dan pasar", heading: "PORTOFOLIO - NON NDA", sub: "SOLAR NUSANTARA", web: "solar-nusantara.id", color: SKY, shade: true, cards: [[99, 166, 1242, 536]],
    photos: [["p1-semarang", 108, 174, 398, 517], ["p1-tangerang-a", 519, 174, 398, 194], ["p1-tangerang-b", 519, 379, 398, 312], ["p1-klaten", 931, 174, 398, 517]],
    labels: [caption(125, 625, "Factory - Semarang", "2.1 MWp - ON GRID", 20), caption(535, 625, "Factory - Tangerang", "643.5 kWp - ON GRID", 20), caption(944, 625, "Market - Klaten", "208 kWp - ON GRID", 20)] },
  { key: "portfolio-2", title: "Portofolio pabrik", heading: "PORTOFOLIO - NON NDA", sub: "SOLAR NUSANTARA", web: "solar-nusantara.id", color: SKY, shade: true, cards: [[99, 166, 732, 536], [844, 166, 523, 536]],
    photos: [["p2-sragen-a", 110, 176, 711, 272], ["p2-sragen-b", 110, 461, 294, 230], ["p2-sragen-c", 411, 461, 410, 230], ["p2-sukoharjo", 852, 176, 507, 272], ["p2-sukabumi", 852, 461, 507, 230]],
    labels: [caption(123, 188, "Factory - Sragen", "4.9 MWp - ON GRID", 27.5), caption(861, 382, "Factory - Telukan Sukoharjo", "470 kWp - ON GRID", 21), caption(861, 623, "Factory - Sukabumi", "3.8 MWp - ON GRID", 21)] },
  { key: "portfolio-ground", title: "Portofolio ground mounted", heading: "PORTOFOLIO - NON NDA", sub: "SOLAR NUSANTARA", web: "solar-nusantara.id", color: SKY, shade: true, cards: [[98, 184, 1261, 524]],
    photos: [["p3-team", 110, 201, 365, 487], ["p3-site", 482, 201, 862, 487]], labels: [caption(515, 597, "Ground Mounted", "4.6 MWp", 27.5)] },
  { key: "portfolio-retail", title: "Portofolio retail", heading: "PORTOFOLIO - RETAIL", sub: "SONUSHUB", web: "sonushub.id", color: BLUE, shade: true, cards: [[99, 162, 1242, 540]],
    photos: Array.from({ length: 8 }, (_, i): Photo => [`p4-${i + 1}`, [111, 418, 727, 1034][i % 4], i < 4 ? 174 : 439, 295, 252]),
    labels: [["Residensial - Semarang", "7.7 kWp - ON GRID"], ["Office Building - Semarang", "23.1 kWp - ON GRID"], ["Parking Lot - Tangerang", "26.9 kWp - ON GRID"], ["Port - Kalimantan Timur", "60.5 kWp"], ["Apartment - Yogyakarta", "15 kWp - ON GRID"], ["Art Gallery - Jakarta", "40 kWp - ON GRID"], ["Office Building - Semarang", "10 kWp - ON GRID"], ["Residensial - Purwodadi", "1.8 kWp - ON GRID"]]
      .map(([n, p], i) => ({ ...caption([129, 431, 740, 1047][i % 4], i < 4 ? 366 : 627, n, p, 17), at: [[129, 431, 740, 1047][i % 4], i < 4 ? 366 : 627, 275] })) },
  { key: "portfolio-material", title: "Portofolio material", heading: "PORTOFOLIO - MATERIAL", sub: "SONUSHUB", web: "sonushub.id", color: BLUE, cards: [[86, 172, 320, 529], [380, 469, 231, 232], [421, 172, 421, 282], [856, 172, 421, 282], [627, 469, 302, 232], [947, 469, 330, 232]],
    photos: [["p5-1", 98, 192, 148, 245], ["p5-2", 253, 192, 141, 245], ["p5-3", 98, 454, 296, 233], ["p5-4", 433, 187, 122, 180], ["p5-5", 565, 187, 122, 180], ["p5-6", 696, 187, 134, 180], ["p5-9", 872, 193, 387, 160], ["p5-7", 641, 480, 274, 128], ["p5-8", 962, 480, 302, 128]],
    labels: [{ at: [421, 482, 185], text: "Mounting System", size: 32, weight: 500 }, { at: [421, 573, 180], text: "Cilegon", size: 23 }, { at: [421, 634, 188], text: "**4.6 MWp**", size: 36 }, ...card(433, 370, "Walkway", "Semarang", "2.1 MWp"), ...card(872, 357, "Cable", "Sragen", "4.9 MWp"), ...card(641, 615, "PLTS On Grid", "Jawa Tengah", "10 kWp"), ...card(964, 615, "PLTS Hybrid", "Yogyakarta", "18 kWp")] },
];
const portfolio = (p: Portfolio): Slide => ({ key: p.key, title: p.title, body: <>
  {heading(p.heading)}{sub(p.sub)}{p.cards.map((c) => shape(...c, p.color, 6))}
  {p.photos.map(([file, ...at]) => <Pic key={file} id={file} name="Foto portofolio" at={at} src={pic(file)} style={{ borderRadius: 4 }} />)}
  {p.shade && p.labels.map((l, i) => { // The fade behind a caption covers the photo it stands on.
    const [, x, y, w, h] = p.photos.find(([, x, y, w, h]) => l.at[0] >= x && l.at[0] < x + w && l.at[1] >= y && l.at[1] < y + h)!, top = l.at[1] < y + h / 2;
    return <div key={i} className="at" style={{ left: x, top: top ? y : y + h - 120, width: w, height: 120, borderRadius: 4, pointerEvents: "none", background: `linear-gradient(to ${top ? "bottom" : "top"},rgba(0,0,0,.8),rgba(0,0,0,.45) 55%,transparent)` }} />; })}
  {p.labels.map((l, i) => <T key={i} id={`label-${i + 1}`} at={l.at} text={l.text} style={{ color: "#fff", fontSize: l.size, fontWeight: l.weight ?? 400, lineHeight: 1.3, ...(p.shade && { textShadow: "0 0 2px rgba(0,0,0,.6)" }) }} />)}
  {logo(null)}{mid(null, p.web)}
</> });
/** A page that is one picture under a heading. */
const picture = (b: Brand | null, key: string, title: string, head: ReactNode, name: string, at: [number, number, number, number], end: ReactNode): Slide => ({ key, title, body: <>{head}<Pic id="picture" name={title} at={at} src={pic(name)} fit="contain" />{logo(b)}{end}</> });

/** Fills the panel: the slide has no paper scale to keep. */
const fit = (box: { w: number; h: number }, area: { w: number; h: number }) => Math.max(box.w / area.w, box.h / area.h);


/** Plan, side view and 3D model; what is missing leaves its room to the others. */
function drawings(c: DeckContext) {
  const model = c.view ?? (c.ground ? pic("a-frame") : null), both = !!(c.section && model), right = !!(c.section || model);
  const w = right ? 352 : 718, planW = right ? 92 : 188, planH = 122, area: Rect = { x: 3, y: 14, w: planW - 18, h: planH - 28 };
  const turn = Number((c.layout.site as any)?.rotationDeg) || 0;
  const panel = (id: string, title: string, at: [number, number, number, number], children: ReactNode) => <Box id={id} name={title} at={at}><div className="panel"><b>{title}</b>{children}</div></Box>;
  return (
    <>
      {panel("plan", `Denah Tata Letak 2D (${num(c.modules)} Modul, ${num(c.dcKwp, 2)} kWp)`, [703, 150, w, 530],
        <svg className="dw plan" viewBox={`0 0 ${planW} ${planH}`} role="img" aria-label="Denah tata letak modul">
          <PlanDrawing plan={c.plan} scale={fit(c.plan.view, area)} area={area} north={turn} />
          <g transform={`translate(${planW - 10} 9)`}><path d="M0 4L-2 5L0 -5L2 5Z" fill="#111" transform={`rotate(${turn})`} /><text className="c" x={7 * Math.sin((turn * Math.PI) / 180)} y={1 - 7 * Math.cos((turn * Math.PI) / 180)}>N</text></g>
        </svg>)}
      {c.section && panel("section", `Potongan Samping (Tilt ${num(c.section.tilt, c.section.tilt % 1 ? 1 : 0)}°)`, [1069, 150, 352, both ? 258 : 530],
        <svg className="dw" viewBox="0 0 120 70" role="img" aria-label="Potongan samping meja"><SectionDrawing section={c.section} scale={fit(sectionSize(c.section), { w: 96, h: 60 })} area={{ x: 4, y: 2, w: 112, h: 64 }} /></svg>)}
      {model && panel("model", c.view ? "Model 3D" : "Ilustrasi Rangka A-Frame (1 Bay)", [1069, both ? 420 : 150, 352, both ? 260 : 530], <img src={model} alt="" style={{ height: both ? 218 : 480, objectFit: "contain" }} />)}
    </>
  );
}

const WARRANTY = [["1 Year", "Installation Warranty", 86], ["5 Years +", "Inverter Warranty", 124], ["10 Years", "Solar PV Warranty", 160], ["25 Years", "Performance Warranty", 198]] as const;
const PROFILE = `Solar Nusantara is a company focused on renewable energy, encompassing:
- Rooftop solar power system development for businesses
- Biomass energy solutions
- An online renewable-energy trading platform (SonusHUB and SonusID)
As part of its environmental, social, and governance commitment, Solar Nusantara initiated the Program Indonesia Terang (PINTAR) to provide electrification for remote areas across Indonesia, especially regions outside Java.
Solar Nusantara has collaborated with PLN Icon Plus through an Operational Cooperation Agreement (KSO) No. 16.01/SID-KSO/ICP/VI/2023 in the field of rooftop solar power systems. Solar Nusantara is also a strong strategic partner of Sharp Solar Solution Asia Co., Ltd, a global Japanese solar power manufacturer and developer, for the Indonesian market.
To support business growth and more strategic expansion, Solar Nusantara has established partnerships with various domestic and international stakeholders, across both government and private sectors.`;
const CONTACT: Array<[string, string, string, number, number, number]> = [["phone", "Telephone", "0821 7000 0575\n0821 8000 0575", 73, 160, 14], ["address", "Address", "PDIN Building 2nd FL\nJl C. Simanjuntak Terban\nGondokusuman Kota Yogyakarta\nDIY Indonesia", 246, 245, 14], ["email", "Email", "busdev.sonus@solar-nusantara.id", 499, 285, 15], ["website", "Website", "solar-nusantara.id", 794, 150, 15]];
/** Long client names get smaller type instead of a second line that runs into what is below. */
const shrink = (text: string, size: number, chars: number) => Math.round(size * Math.min(1, Math.max(.6, chars / text.length)) * 10) / 10;

/** The same three columns as the house deck, without the ones the company left empty. */
const brandContact = (b: Brand) => ([["phone", "Telephone", b.phone, 73, 160, 14], ["address", "Address", b.address, 246, 285, 14], ["email", "Email", [b.email, b.website].filter(Boolean).join("\n"), 545, 330, 14]] as typeof CONTACT).filter((x) => x[2]);
const ownProfile = (b: Brand): Slide => ({ key: "profile", title: "Profil perusahaan", body: <>
  <T id="title" at={[84, 80, 1150]} text={`**COMPANY PROFILE**\n${b.name.toUpperCase()}`} style={{ fontSize: shrink(b.name, 44, 44), lineHeight: 1.2 }} />
  <T id="text" gap={14} at={[86, 236, 1268]} text={b.about} style={{ fontSize: b.about.length > 800 ? 19 : 23, lineHeight: 1.45 }} />
  {shape(84, 206, 120, 5, BLUE)}{logo(b)}{foot(b)}
</> });

export function deckSlides(c: DeckContext): Slide[] {
  const { facts: f, deck } = c;
  const b: Brand | null = c.brand ? {
    ...c.brand,
    ...(deck.contactName.trim() ? { name: deck.contactName.trim() } : {}),
    ...(deck.contactPhone.trim() ? { phone: deck.contactPhone.trim() } : {}),
    ...(deck.contactEmail.trim() ? { email: deck.contactEmail.trim() } : {}),
  } : null;
  const siteMap = <div className="map" style={{ width: "100%", height: "100%" }}><SiteMap layout={c.layout} /></div>;
  const site = c.site ? <img className="fill" src={c.site} alt="Lokasi proyek" /> : c.satellite ? siteMap : <div className="fill" style={{ background: "#edf8ff" }} />;
  const ground = c.satellite ?? c.site;
  const backdrop = ground ? <img className="fill" src={ground} alt="Lokasi proyek" /> : <div className="fill" style={{ background: BLUE }} />;
  const contact = [deck.contactName, deck.contactPhone, deck.contactEmail].filter(Boolean).join("\n");
  const price = `RP ${c.valueIdr === null ? DASH : `${num(c.valueIdr)} *`}`;
  return [
    { key: "cover", title: "Sampul", body: <>
      <Box id="photo" name="Gambar sampul" at={[918, 0, 522, 810]} style={{ clipPath: "polygon(0 0,100% 0,100% 100%,0 100%,45.2% 50%)" }}>{backdrop}</Box>
      {logo(b, 80, 39)}
      <T id="kind" at={[58, 246, 880]} text="INDICATIVE PROPOSAL" style={{ fontSize: 50, lineHeight: 1.3, fontWeight: 700, color: NAVY }} />
      <T id="title" live at={[58, 325, 880]} text={f.title} style={{ fontSize: shrink(f.title, 28, 96), lineHeight: 1.25, fontWeight: 600, letterSpacing: 1.6, color: NAVY }} />
      {f.place && <T id="place" live at={[58, f.title.length > 36 ? 412 : 368, 880]} text={f.place} style={{ fontSize: 17, fontWeight: 600, color: NAVY }} />}
      {(b ? brandContact(b) : CONTACT).map(([id, name, text, x, w, size]) => <T key={id} id={id} at={[x, 648, w]} text={`**${name}**\n${text}`} style={{ fontSize: size, lineHeight: 1.2, color: NAVY }} />)}
      {c.docNo && <T id="number" live at={[1040, 736, 340]} text={c.docNo} style={{ padding: "5px 12px", background: "rgba(0,0,0,.55)", color: "#fff", fontSize: shrink(c.docNo, 16, 30), letterSpacing: 1.2, whiteSpace: "nowrap", textAlign: "center" }} />}
    </> },
    ...(b ? (b.about ? [ownProfile(b)] : []) : [{ key: "profile", title: "Profil perusahaan", body: <>
      <T id="title" at={[84, 80, 690]} text={"**COMPANY PROFILE**\nTRIPOWER SOLAR NUSANTARA"} style={{ fontSize: 44, lineHeight: 1.2 }} />
      <T id="text" list gap={20} at={[107, 251, 582]} text={PROFILE} style={{ fontSize: 14.4, lineHeight: 1.37, letterSpacing: .5, fontWeight: 500, textAlign: "justify" }} />
      {shape(785, 0, 335, 405, BLUE)}{shape(1120, 405, 320, 405, BLUE)}
      <Pic id="photo-1" name="Foto teknisi" at={[1120, 0, 320, 405]} src={pic("profile-tech")} /><Pic id="photo-2" name="Foto atap" at={[785, 405, 335, 405]} src={pic("profile-roof")} />
      <T id="claim-1" at={[795, 178, 320]} text="WE REFER TO THIS COLLABORATION AS" style={{ color: "#fff", fontSize: 30, lineHeight: .95, fontWeight: 600 }} />
      <T id="claim-2" at={[1157, 522, 270]} text="SYNERGY FOR NEW ENERGY OF INDONESIA" style={{ color: "#fff", fontSize: 43, lineHeight: .98, fontWeight: 700 }} />
    </> }]),
    picture(b, "system", "Sistem PLTS", <>{heading("SOLAR POWER / PV SYSTEM")}<T id="sub" at={[86, 130, 900]} text={b ? "PV (Photo Voltaic)" : "Tripower Solar Nusantara - PV (Photo Voltaic)"} style={{ fontSize: 17, letterSpacing: 4.5, fontWeight: 300 }} /></>, "pv-system", [85, 173, 1270, 518], mid(b)),
    ...(b ? [] : [
    picture(b, "sonushub", "SonusHUB", <>{heading("SONUSHUB")}{sub("TRIPOWER SOLAR NUSANTARA")}</>, "sonushub", [110, 190, 1222, 528], mid(b)),
    picture(b, "partners", "Mitra", <><T id="title" at={[220, 52, 1000]} text="OUR PARTNERS" style={{ textAlign: "center", fontSize: 50, lineHeight: 1.2, fontWeight: 700 }} /><T id="sub" at={[220, 112, 1000]} text="TRIPOWER SOLAR NUSANTARA" style={{ textAlign: "center", fontSize: 17, letterSpacing: 4.5, fontWeight: 300 }} /></>, "partners", [50, 145, 1340, 520], mid(b)),
    ...PORTFOLIO.map(portfolio),
    ]),
    picture(b, "flow", "Alur proyek", heading("PROJECT FLOW"), "flow", [80, 215, 1285, 455], mid(b)),
    { key: "project", title: "Data proyek", body: <>
      <Box id="photo" name="Gambar lokasi" at={[0, 0, 878, 810]}>{backdrop}</Box>
      <T id="title" live at={[913, 166, 470]} text={f.system} style={{ textAlign: "right", fontSize: 41, lineHeight: .97, fontWeight: 700, color: NAVY }} />
      <T id="names" at={[943, 610, 198]} text={`**ELECTRICAL DATA:**\n${f.electrical.map(([k]) => `**${k}**`).join("\n")}`} style={{ fontSize: 19, lineHeight: 1.12 }} />
      <T id="values" live at={[1141, 610, 280]} text={`\n${f.electrical.map(([, v]) => `: ${v}`).join("\n")}`} style={{ fontSize: 19, lineHeight: 1.12 }} />
      {logo(b)}{foot(b)}
    </> },
    { key: "location", title: "Lokasi", body: <>
      {heading("PREVIEW LOCATION")}{sub(f.subtitle, true)}
      <T id="specs" live list at={[102, 172, 425]} text={f.specs.map(([k, v]) => `${k} : ${v}`).join("\n")} style={{ fontSize: 27, lineHeight: 1.38 }} />
      <Box id="photo" name="Gambar lokasi" at={[529, 176, 864, 486]}>{site}</Box>{logo(b)}{foot(b)}
    </> },
    { key: "data", title: "Data dan analisis", body: <>
      {heading("DATA AND ANALYSIS")}{sub(f.subtitle, true)}
      <T id="analysis" live at={[80, 202, 1295]} text={["Potential Overview", ...f.analysis].join("\n")} style={{ fontSize: 20.5, lineHeight: 2.3, textAlign: "justify" }} />{logo(b)}{mid(b)}
    </> },
    { key: "price", title: "Skema dan harga", body: <>
      {heading(f.scheme, { fontSize: shrink(f.scheme, 40, 48), whiteSpace: "nowrap" }, true)}{sub(f.subtitle, true)}
      <T id="label" at={[76, 178, 605]} text="ESTIMATED PROJECT VALUE" style={{ textAlign: "center", fontSize: 38 }} />
      <T id="price" live at={[76, 242, 605]} text={price} style={{ textAlign: "center", fontSize: 40, fontWeight: 700, color: BLUE }} />
      <T id="terms" list at={[96, 338, 585]} text={[...(deck.brandClass ? ["Component Spec: Solar Panel Tier 1 & Inverter Big 10 Brand."] : []), "Prices are exclusive of tax (PPN).", "This is a preliminary indicative proposal.", "Maintenance cost: 0-2% of the project value for a 1-year contract period."].join("\n")} style={{ fontSize: 19.5, lineHeight: 1.4 }} />
      {drawings(c)}{logo(b)}{foot(b)}
    </> },
    ...(c.battery ? [{ key: "battery", title: "Baterai", body: <>
      {heading("BATTERY ENERGY STORAGE")}{sub(f.subtitle, true)}
      <T id="rows" live list at={[102, 190, 1240]} text={c.battery.slide.map(([k, v]) => (k ? `${k} : ${v}` : v)).join("\n")} style={{ fontSize: 15, lineHeight: 1.4 }} />
      <T id="note" at={[102, 730, 1240]} text={c.battery.ready ? `Estimated from ${c.battery.period}. Final figures follow detailed engineering.` : "Battery results are not yet calculated for this design."} style={{ fontSize: 16, color: "#545454" }} />{logo(b)}{mid(b)}
    </> }] : []),
    ...(b ? [] : [
    picture(b, "components", "Komponen dan garansi", heading("TECHNICAL SPECIFICATIONS - SUPPORTING COMPONENTS", { fontSize: 40 }), "components", [86, 160, 1270, 556], mid(b)),
    ]),
    picture(b, "licensing", "Perizinan PLN", <>{heading("SOLAR POWER PLANT (PLTS) LICENSING")}<T id="note" at={[88, 703, 1000]} text="Note: The licensing window is open only **twice a year**, in **January and July.**" style={{ fontSize: 21 }} /></>, "licensing", [80, 134, 1016, 566], foot(b)),
    ...(b ? [] : [
    picture(b, "timeline", "Jadwal proyek", heading("PROJECT TIMELINE"), "timeline", [78, 210, 1286, 390], foot(b)),
    picture(b, "standard", "Standar kerja", <>{heading("TRIPOWER SOLAR NUSANTARA\nWORKING STANDARD")}<T id="text" at={[86, 196, 1270]} text="As an EPC (Engineering, Procurement, and Construction) company that is both ISO 9001 and 14001 certified and trusted by global partners such as Sembcorp and Sharp Solar Solution Asia, Tripower Solar Nusantara is committed to continuously improving its business processes by implementing rigorous work standards in every project." style={{ fontSize: 17, lineHeight: 1.35 }} /></>, "standard", [82, 290, 1278, 426], mid(b)),
    { key: "warranty", title: "K3 dan garansi", body: <>
      {heading("SAFETY AND PRODUCT WARRANTY")}
      <T id="text" gap={28} at={[81, 206, 740]} text={"Tripower Solar Nusantara always comply and conduct to the safety and health protocol according to both government and client requirements.\nSolar Nusantara also provides with quality and warranty in terms of products and services provided."} style={{ fontSize: 20, lineHeight: 1.38 }} />
      <T id="warranty" at={[81, 413, 167, 50]} text="Warranty" style={{ padding: "8px 15px", borderRadius: "10px 10px 0 0", background: NAVY, color: "#fff", fontSize: 26, lineHeight: 1.3, fontWeight: 700 }} />
      <div className="at" style={{ left: 81, top: 458, width: 663, height: 231, border: `3px solid ${NAVY}`, borderRadius: "0 10px 10px 10px" }} />
      {WARRANTY.map(([, what, w], i) => <svg key={what} className="at" style={{ left: 125, top: 479 + i * 49 }} width={w} height={45} viewBox={`0 0 ${w} 45`} aria-hidden="true"><path d={`M22 0H${w - 20}L${w} 22.5L${w - 20} 45H22A22 22 0 0 1 22 0Z`} fill={NAVY} /><circle cx={23} cy={22.5} r={16} fill="#fff" /><path d="M17 22.5H29" stroke={NAVY} strokeWidth={6} strokeLinecap="round" /></svg>)}
      {WARRANTY.map(([years, what, w], i) => <T key={what} id={`warranty-${i + 1}`} at={[135 + w, 488 + i * 49, 400]} text={`${years} **${what}**`} style={{ fontSize: 20, fontWeight: 300, color: NAVY }} />)}
      <T id="k3" at={[860, 254, 515]} text="Keselamatan dan Kesehatan Kerja (K3)" style={{ textAlign: "center", fontSize: 43, lineHeight: 1.4, fontWeight: 700, fontStyle: "italic", color: NAVY }} />
      <Pic id="k3-logo" name="Logo K3" at={[980, 430, 277, 267]} src={pic("k3")} fit="contain" />{logo(b)}
    </> },
    ]),
    { key: "thanks", title: "Penutup", body: <>
      <T id="title" at={[105, 116, 900]} text="THANK YOU" style={{ fontSize: 92, lineHeight: 1.3, fontWeight: 700, color: BLUE }} /><T id="web" at={[111, 251, 700]} text={b ? b.name : "solar-nusantara.id  |  sonushub.id"} style={{ fontSize: 24, color: NAVY }} />
      <T id="lead" at={[111, 518, 600]} text="For more information, please contact:" style={{ fontSize: 18, color: "#545454" }} />
      {contact && <T id="contact" live at={[111, 565, 700]} text={contact} style={{ fontSize: 18, lineHeight: 1.15, fontWeight: 700, color: BLUE }} />}
      <T id="office" at={[111, 662, 600]} text={b ? [b.email, b.phone, b.website].filter(Boolean).join("\n") : "busdev.sonus@solar-nusantara.id\n0821 7000 0575\n0821 8000 0575"} style={{ fontSize: 18, lineHeight: 1.3, color: "#1487ce" }} />{logo(b)}
    </> },
  ];
}
