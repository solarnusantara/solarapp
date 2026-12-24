import { describe, expect, it } from "vitest";
import { gpsOf } from "./photos";
import { pictureAt, roofOnMap } from "./roofMap";
import { loadTable, rodOhm } from "./sheets";
import { deriveDesign } from "./design";
import { distanceKm, parseWeather, summary } from "./weather";

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const hours = (fn: (m: number, d: number, h: number) => string) => DAYS.flatMap((n, m) => Array.from({ length: n }, (_, d) => Array.from({ length: 24 }, (_, h) => fn(m + 1, d + 1, h)))).flat();
const two = (v: number) => String(v).padStart(2, "0");
const sun = (h: number) => (h === 12 ? 900 : 0);

describe("weather files", () => {
  it("reads EPW, whose hour 13 is the hour that starts at 12.00", () => {
    const head = ["LOCATION,Semarang,JT,IDN,SRC,968390,-6.98,110.38,7.0,3.0", ...Array(6).fill("X"), "DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31"];
    const row = (m: number, d: number, h: number) => { const f = Array(35).fill("0"); f[0] = "2010"; f[1] = `${m}`; f[2] = `${d}`; f[3] = `${h + 1}`; f[6] = "27.5"; f[13] = `${sun(h)}`; f[14] = "500"; f[15] = "300"; f[20] = "180"; f[21] = "2.1"; return f.join(","); };
    const w = parseWeather([...head, ...hours(row)].join("\r\n"), "a.epw", null);
    expect([w.data.name, w.lat, w.lng, w.data.utcOffsetH, w.data.instantH, w.data.ghi[12], w.data.temp[0], w.data.wind[0]]).toEqual(["EPW Semarang", -6.98, 110.38, 7, 0.5, 900, 27.5, 2.1]);
    expect(summary(w.data).ghi).toBe(Math.round(365 * 0.9));
  });
  it("reads TMY3", () => {
    const row = (m: number, d: number, h: number) => `${two(m)}/${two(d)}/1995,${two(h + 1)}:00,1,1,${sun(h)},1,500,1,300,27,1.5`;
    const w = parseWeather(['723,"KOTA",XX,7,-7.1,110.5,10', "Date (MM/DD/YYYY),Time (HH:MM),ETR (W/m^2),ETRN (W/m^2),GHI (W/m^2),GHI source,DNI (W/m^2),DNI source,DHI (W/m^2),Dry-bulb (C),Wspd (m/s)", ...hours(row)].join("\n"), "a.csv", null);
    expect([w.data.name, w.data.ghi[12], w.data.dni[5], w.data.temp[8759]]).toEqual(["TMY3 KOTA", 900, 500, 27]);
  });
  const csvRow = (m: number, d: number, h: number) => `2023-${two(m)}-${two(d)} ${two(h)}:00;${sun(h)};0;0;27,5;2`;
  const csv = (rows: string[]) => ["waktu;GHI;DNI;DHI;Suhu;Angin", ...rows].join("\n");
  it("reads a CSV with Indonesian decimals, and asks for its time zone", () => {
    expect(parseWeather(csv(hours(csvRow)), "stasiun.csv", 7).data.temp[3]).toBe(27.5);
    expect(() => parseWeather(csv(hours(csvRow)), "stasiun.csv", null)).toThrow("zona waktu");
  });
  it("refuses gaps, repeats, impossible values and missing columns instead of filling them", () => {
    const all = hours(csvRow);
    expect(() => parseWeather(csv(all.filter((_, i) => i !== 24 * 31 + 5)), "a.csv", 7)).toThrow("1/2 jam 5.00");
    expect(() => parseWeather(csv([...all, all[0]]), "a.csv", 7)).toThrow("dua kali");
    expect(() => parseWeather(csv(all.map((r, i) => (i === 9 ? r.replace("27,5", "999") : r))), "a.csv", 7)).toThrow("Baris 11: suhu udara");
    expect(() => parseWeather("waktu;GHI;Suhu\n2023-01-01 00:00;0;27", "a.csv", 7)).toThrow("DNI, DHI, kecepatan angin");
  });
  it("leaves 29 February out and says so", () => {
    const leap = Array.from({ length: 24 }, (_, h) => csvRow(2, 29, h));
    expect(parseWeather(csv([...hours(csvRow), ...leap]), "a.csv", 7).notes).toHaveLength(1);
  });
});

it("puts the roof back where the satellite crop took it from", () => {
  // The map crop: rx = east·cos + north·sin, ry = −east·sin + north·cos, y points down.
  const rot = 30, r = (rot * Math.PI) / 180, at = { lat: -6.96, lng: 110.33 }, east = 25, north = 10;
  const x = (east * Math.cos(r) + north * Math.sin(r)) * 1000 + 50000, y = 40000 - (-east * Math.sin(r) + north * Math.cos(r)) * 1000;
  const layout: any = { site: { rotationDeg: rot, coordinates: at, imageCenterMm: { x: 50000, y: 40000 } }, settings: {}, segments: [{ id: "a", polygon: [{ x, y }, { x: x + 10000, y }, { x: x + 10000, y: y + 5000 }] }] };
  const { shapes, areaM2 } = roofOnMap(layout), p = shapes[0].path[0];
  expect((p.lat - at.lat) * 111319.49).toBeCloseTo(north, 3);
  expect((p.lng - at.lng) * 111319.49 * Math.cos((at.lat * Math.PI) / 180)).toBeCloseTo(east, 3);
  expect(areaM2).toBe(25);
  // A pin moved afterwards does not drag the roof along.
  const moved = { ...layout, backgroundImage: "https://maps.googleapis.com/maps/api/staticmap?center=-6.96,110.33&zoom=19", site: { ...layout.site, coordinates: { lat: -7, lng: 111 } } };
  expect(roofOnMap(moved).shapes[0].path[0].lat).toBeCloseTo(p.lat, 9);
});

it("starts an empty drawing on the picture of the project's location", () => {
  const at = { lat: -7.7524, lng: 110.3612 }, pic = pictureAt(at, "k"), mid = (pic.spanM * 1000) / 2;
  expect(pic.spanM).toBeCloseTo(189.35, 1);
  // What is drawn in the middle of the picture lies on the location.
  const layout: any = { backgroundImage: pic.src, site: { imageCenterMm: { x: mid, y: mid } }, settings: {}, segments: [{ id: "a", polygon: [{ x: mid, y: mid }, { x: mid + 1000, y: mid }, { x: mid, y: mid + 1000 }] }] };
  const p = roofOnMap(layout).shapes[0].path[0];
  expect([p.lat, p.lng]).toEqual([at.lat, at.lng]);
});

it("measures distance between two points", () => expect(distanceKm({ lat: 0, lng: 110 }, { lat: 0, lng: 111 })).toBeCloseTo(111.2, 1));

it("reads where a photo was taken", () => {
  const b = new DataView(new ArrayBuffer(200)); let o = 0;
  const u16 = (v: number) => { b.setUint16(o, v); o += 2; }, u32 = (v: number) => { b.setUint32(o, v); o += 4; };
  u16(0xffd8); u16(0xffe1); u16(190); u32(0x45786966); u16(0);
  u16(0x4d4d); u16(42); u32(8);
  u16(1); u16(0x8825); u16(4); u32(1); u32(26); u32(0);
  const entry = (t: number, type: number, n: number, v: number) => { u16(t); u16(type); u32(n); u32(v); };
  u16(4); entry(1, 2, 2, 0x53000000); entry(2, 5, 3, 80); entry(3, 2, 2, 0x45000000); entry(4, 5, 3, 104); u32(0);
  [6, 1, 57, 1, 36, 1, 110, 1, 19, 1, 48, 1].forEach(u32);
  expect(gpsOf(b.buffer)).toEqual({ lat: -6.96, lng: 110.33 });
  expect(gpsOf(new ArrayBuffer(10))).toBeNull();
});

it("a drone picture without EXIF position still says where it was taken", () => {
  const jpeg = (xmp: string) => new TextEncoder().encode(`....<rdf:Description ${xmp}>`).buffer as ArrayBuffer;
  expect(gpsOf(jpeg('drone-dji:GpsLatitude="-6.765467785" drone-dji:GpsLongitude="+106.789144902"'))).toEqual({ lat: -6.765468, lng: 106.789145 });
  expect(gpsOf(jpeg('drone-dji:GpsLatitude="-6.7" drone-dji:GpsLongtitude="+106.7"'))).toEqual({ lat: -6.7, lng: 106.7 });
  expect(gpsOf(jpeg('drone-dji:GpsLatitude="+0.000000" drone-dji:GpsLongitude="+0.000000"'))).toBeNull();
  expect(gpsOf(jpeg('drone-dji:GpsLatitude="-6.7"'))).toBeNull();
});

it("one rod in even soil follows the published formula, and stays empty without a measurement", () => {
  // rho 100, 3 m, 16 mm: 100/(2π·3) · (ln(8·3/0,016) − 1) = 33,5 ohm
  expect(rodOhm({ soilOhmM: 100, rodM: 3, rodMm: 16 })).toBeCloseTo(33.49, 1);
  expect(rodOhm({ soilOhmM: null, rodM: 3, rodMm: 16 })).toBeNull();
});

it("a load without the rail weight is not printed as a total", () => {
  const panels = [0, 1].map((i) => ({ id: i + 1, x: i * 1154, y: 0, w: 1134, h: 2278 }));
  const base: any = { settings: {}, segments: [{ id: "a", name: "A", panels, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278 }] };
  const row = (settings: any) => { const l = { ...base, settings }; return loadTable(deriveDesign(l, null), l).rows[0]; };
  expect(row({}).slice(4)).toEqual(["-", "-", "-"]);
  expect(row({ mounting: { railKgPerM: 1 } })[4]).not.toBe("-");
});
