// pvDatabase.ts — Authentic Solar PV, Inverter, and BESS Component Library
// Built from official manufacturer datasheets, PVsyst .PAN files, and .OND files.
import { useEffect, useState } from "react";

export interface PVModuleSpec {
  id: string;
  manufacturer: string;
  model: string;
  series: string;
  powerWp: number;
  cellType: "N-Type TOPCon" | "P-Type PERC" | "HJT" | "HPBC / BC";
  bifacial: boolean;
  bifacialityFactor?: number;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  weightKg: number;
  vmp: number; // V
  imp: number; // A
  voc: number; // V
  isc: number; // A
  efficiencyPct: number;
  tempCoeffPmax: number; // %/°C
  tempCoeffVoc: number; // %/°C or mV/°C
  tempCoeffIsc: number; // %/°C
  maxSystemVoltage: number; // V (1000 or 1500)
  maxSeriesFuse: number; // A
  sourceRef: string;
  panFile?: string;
  indicativePriceIdr?: number;
}

export interface InverterSpec {
  id: string;
  manufacturer: string;
  model: string;
  type: "String Inverter" | "Central Inverter" | "Hybrid / Storage Inverter";
  ratedPowerKw: number; // kWac
  maxPowerKw: number; // kWac
  acVoltage: string; // e.g. "400 Vac 3-Ph"
  maxAcCurrentA: number;
  maxDcVoltageV: number;
  mpptVoltageRangeV: [number, number]; // [min, max]
  nominalDcVoltageV: number;
  mpptCount: number;
  inputsPerMppt: number;
  totalDcInputs: number;
  maxDcCurrentA: number;
  maxEfficiencyPct: number;
  euroEfficiencyPct: number;
  dimensionsMm: [number, number, number]; // [W, H, D]
  weightKg: number;
  ipRating: string;
  sourceRef: string;
  ondFile?: string;
}

export interface BatterySpec {
  id: string;
  manufacturer: string;
  model: string;
  category: "Commercial & Industrial (C&I)" | "Utility Scale" | "Residential";
  chemistry: "LFP (LiFePO4)" | "NMC";
  ratedCapacityKwh: number;
  usableCapacityKwh: number;
  continuousPowerKw: number;
  nominalVoltageV: number;
  cRate: string;
  dodPct: number;
  cycleLife: number;
  roundTripEfficiencyPct: number;
  coolingType: "Liquid Cooled" | "HVAC Air Cooled";
  dimensionsMm: [number, number, number]; // [W, H, D]
  weightKg: number;
  ipRating: string;
  fireSuppression: string;
  sourceRef: string;
}

// ---------------------------------------------------------------------------
// 1. AUTHENTIC PV MODULES (Grounded in PVsyst .PAN files & Factory Datasheets)
// ---------------------------------------------------------------------------
export const AUTHENTIC_PV_MODULES: PVModuleSpec[] = [
  {
    id: "longi-lr8-66hgd-620",
    manufacturer: "Longi Solar",
    model: "LR8-66HGD-620 Wp",
    series: "Hi-MO 7 Bifacial Dual-Glass",
    powerWp: 620,
    cellType: "N-Type TOPCon",
    bifacial: true,
    bifacialityFactor: 0.80,
    widthMm: 1134,
    heightMm: 2382,
    depthMm: 30,
    weightKg: 32.2,
    vmp: 40.91,
    imp: 15.16,
    voc: 48.78,
    isc: 16.05,
    efficiencyPct: 22.97,
    tempCoeffPmax: -0.28,
    tempCoeffVoc: -0.254,
    tempCoeffIsc: 0.045,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 30,
    sourceRef: "Datasheet .PAN file (TüV SüD Certified) — Mas Silueta Standard",
    panFile: "Longi_LR8-66HGD-620 Wp.PAN",
    indicativePriceIdr: 1680000,
  },
  {
    id: "longi-lr5-72hth-580m",
    manufacturer: "Longi Solar",
    model: "LR5-72HTH-580M",
    series: "Hi-MO 6 Explorer HPBC",
    powerWp: 580,
    cellType: "HPBC / BC",
    bifacial: false,
    bifacialityFactor: 0.0,
    widthMm: 1134,
    heightMm: 2278,
    depthMm: 35,
    weightKg: 27.5,
    vmp: 44.06,
    imp: 13.17,
    voc: 52.21,
    isc: 14.09,
    efficiencyPct: 22.5,
    tempCoeffPmax: -0.29,
    tempCoeffVoc: -0.23,
    tempCoeffIsc: 0.05,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 25,
    sourceRef: "LONGi Solar Official Datasheet 2024",
    indicativePriceIdr: 1560000,
  },
  {
    id: "jinko-jkm620n-72hl4-bdv",
    manufacturer: "JinkoSolar",
    model: "JKM620N-72HL4-BDV",
    series: "Tiger Neo N-Type Bifacial",
    powerWp: 620,
    cellType: "N-Type TOPCon",
    bifacial: true,
    bifacialityFactor: 0.80,
    widthMm: 1134,
    heightMm: 2382,
    depthMm: 30,
    weightKg: 32.5,
    vmp: 43.12,
    imp: 14.38,
    voc: 51.52,
    isc: 15.02,
    efficiencyPct: 22.95,
    tempCoeffPmax: -0.29,
    tempCoeffVoc: -0.25,
    tempCoeffIsc: 0.045,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 30,
    sourceRef: "JinkoSolar Global Product Datasheet 2024",
    indicativePriceIdr: 1675000,
  },
  {
    id: "trina-tsm-neg21c20-660",
    manufacturer: "Trina Solar",
    model: "TSM-NEG21C.20-660W",
    series: "Vertex N Dual-Glass Bifacial",
    powerWp: 660,
    cellType: "N-Type TOPCon",
    bifacial: true,
    bifacialityFactor: 0.80,
    widthMm: 1303,
    heightMm: 2384,
    depthMm: 33,
    weightKg: 38.3,
    vmp: 39.4,
    imp: 16.76,
    voc: 47.4,
    isc: 17.77,
    efficiencyPct: 21.6,
    tempCoeffPmax: -0.30,
    tempCoeffVoc: -0.25,
    tempCoeffIsc: 0.04,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 35,
    sourceRef: "Trina Solar Vertex N Specification Document",
    indicativePriceIdr: 1780000,
  },
  {
    id: "canadian-cs6w-600t",
    manufacturer: "Canadian Solar",
    model: "CS6W-600T",
    series: "TOPHiKu6 N-Type",
    powerWp: 600,
    cellType: "N-Type TOPCon",
    bifacial: false,
    bifacialityFactor: 0.0,
    widthMm: 1134,
    heightMm: 2278,
    depthMm: 30,
    weightKg: 27.6,
    vmp: 42.4,
    imp: 14.16,
    voc: 51.0,
    isc: 14.88,
    efficiencyPct: 23.2,
    tempCoeffPmax: -0.29,
    tempCoeffVoc: -0.25,
    tempCoeffIsc: 0.05,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 25,
    sourceRef: "Canadian Solar Technical Datasheet",
    indicativePriceIdr: 1620000,
  },
  {
    id: "tongwei-twmnh-66hd625",
    manufacturer: "Tongwei Solar",
    model: "TWMNH-66HD625",
    series: "TNC-G12R 66-Cell Bifacial Dual-Glass",
    powerWp: 625,
    cellType: "N-Type TOPCon",
    bifacial: true,
    bifacialityFactor: 0.80,
    widthMm: 1134,
    heightMm: 2382,
    depthMm: 30,
    weightKg: 32.5,
    vmp: 40.96,
    imp: 15.26,
    voc: 49.30,
    isc: 16.12,
    efficiencyPct: 23.1,
    tempCoeffPmax: -0.28,
    tempCoeffVoc: -0.24,
    tempCoeffIsc: 0.046,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 30,
    sourceRef: "Tongwei Solar TWMNH-66HD625 Official Datasheet",
    indicativePriceIdr: 1690000,
  },
  {
    id: "ja-solar-jam72d40-585",
    manufacturer: "JA Solar",
    model: "JAM72D40-585/LB",
    series: "DeepBlue 4.0 Pro Bifacial",
    powerWp: 585,
    cellType: "N-Type TOPCon",
    bifacial: true,
    bifacialityFactor: 0.80,
    widthMm: 1134,
    heightMm: 2278,
    depthMm: 30,
    weightKg: 31.8,
    vmp: 43.18,
    imp: 13.55,
    voc: 51.68,
    isc: 14.36,
    efficiencyPct: 22.6,
    tempCoeffPmax: -0.30,
    tempCoeffVoc: -0.26,
    tempCoeffIsc: 0.046,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 30,
    sourceRef: "JA Solar Official Product Brochure 2024",
    indicativePriceIdr: 1580000,
  },
  {
    id: "solar-karya-sk-625-132m",
    manufacturer: "Solar Karya",
    model: "SK-625-132M",
    series: "N-Type Monocrystalline (White Backsheet · Anti-Reflection)",
    powerWp: 625,
    cellType: "N-Type TOPCon",
    bifacial: false,
    bifacialityFactor: 0.0,
    widthMm: 1134,
    heightMm: 2382,
    depthMm: 30,
    weightKg: 29.79,
    vmp: 41.58,
    imp: 14.55,
    voc: 50.09,
    isc: 15.96,
    efficiencyPct: 22.19,
    tempCoeffPmax: -0.24,
    tempCoeffVoc: -0.24,
    tempCoeffIsc: 0.04,
    maxSystemVoltage: 1500,
    maxSeriesFuse: 25,
    sourceRef: "PT. Solar Karya Indonesia Datasheet (SK625FRM132M-Flyer-White.pdf)",
    indicativePriceIdr: 1700000,
  },
];

// ---------------------------------------------------------------------------
// 2. AUTHENTIC INVERTERS (Grounded in PVsyst .OND files & Factory Datasheets)
// ---------------------------------------------------------------------------
export const AUTHENTIC_INVERTERS: InverterSpec[] = [
  // --- 1-Phase Residential & Small Commercial (3–8 kW) ---
  {
    id: "huawei-sun2000-3ktl-l1",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-3KTL-L1",
    type: "Hybrid / Storage Inverter",
    ratedPowerKw: 3,
    maxPowerKw: 3.3,
    acVoltage: "230 Vac 1-Ph",
    maxAcCurrentA: 15.0,
    maxDcVoltageV: 600,
    mpptVoltageRangeV: [90, 560],
    nominalDcVoltageV: 360,
    mpptCount: 2,
    inputsPerMppt: 1,
    totalDcInputs: 2,
    maxDcCurrentA: 25,
    maxEfficiencyPct: 98.3,
    euroEfficiencyPct: 97.3,
    dimensionsMm: [365, 365, 156],
    weightKg: 12.0,
    ipRating: "IP65",
    sourceRef: "Huawei FusionSolar Residential Datasheet 2024",
  },
  {
    id: "huawei-sun2000-5ktl-l1",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-5KTL-L1",
    type: "Hybrid / Storage Inverter",
    ratedPowerKw: 5,
    maxPowerKw: 5.5,
    acVoltage: "230 Vac 1-Ph",
    maxAcCurrentA: 25.0,
    maxDcVoltageV: 600,
    mpptVoltageRangeV: [90, 560],
    nominalDcVoltageV: 360,
    mpptCount: 2,
    inputsPerMppt: 1,
    totalDcInputs: 2,
    maxDcCurrentA: 25,
    maxEfficiencyPct: 98.4,
    euroEfficiencyPct: 97.8,
    dimensionsMm: [365, 365, 156],
    weightKg: 12.0,
    ipRating: "IP65",
    sourceRef: "Huawei FusionSolar Residential Datasheet 2024",
  },
  {
    id: "sungrow-sg5rs",
    manufacturer: "Sungrow Power Supply",
    model: "SG5.0RS",
    type: "String Inverter",
    ratedPowerKw: 5,
    maxPowerKw: 5.0,
    acVoltage: "230 Vac 1-Ph",
    maxAcCurrentA: 22.8,
    maxDcVoltageV: 600,
    mpptVoltageRangeV: [40, 560],
    nominalDcVoltageV: 360,
    mpptCount: 2,
    inputsPerMppt: 1,
    totalDcInputs: 2,
    maxDcCurrentA: 32,
    maxEfficiencyPct: 97.8,
    euroEfficiencyPct: 97.3,
    dimensionsMm: [410, 270, 150],
    weightKg: 10.0,
    ipRating: "IP65",
    sourceRef: "Sungrow Residential String Datasheet 2024",
  },
  {
    id: "growatt-min-6000tl-x",
    manufacturer: "Growatt New Energy",
    model: "MIN 6000TL-X",
    type: "String Inverter",
    ratedPowerKw: 6,
    maxPowerKw: 6.0,
    acVoltage: "230 Vac 1-Ph",
    maxAcCurrentA: 27.2,
    maxDcVoltageV: 550,
    mpptVoltageRangeV: [80, 550],
    nominalDcVoltageV: 360,
    mpptCount: 2,
    inputsPerMppt: 1,
    totalDcInputs: 2,
    maxDcCurrentA: 27,
    maxEfficiencyPct: 98.4,
    euroEfficiencyPct: 97.5,
    dimensionsMm: [375, 350, 160],
    weightKg: 10.8,
    ipRating: "IP65",
    sourceRef: "Growatt MIN Series Datasheet 2024",
  },
  {
    id: "deye-sun-8k-sg01lp1",
    manufacturer: "Deye Inverter",
    model: "SUN-8K-SG01LP1-EU",
    type: "Hybrid / Storage Inverter",
    ratedPowerKw: 8,
    maxPowerKw: 8.8,
    acVoltage: "230 Vac 1-Ph",
    maxAcCurrentA: 38.3,
    maxDcVoltageV: 500,
    mpptVoltageRangeV: [125, 425],
    nominalDcVoltageV: 370,
    mpptCount: 2,
    inputsPerMppt: 2,
    totalDcInputs: 4,
    maxDcCurrentA: 52,
    maxEfficiencyPct: 97.6,
    euroEfficiencyPct: 96.5,
    dimensionsMm: [420, 670, 233],
    weightKg: 32.0,
    ipRating: "IP65",
    sourceRef: "Deye Single-Phase Hybrid Datasheet 2024",
  },
  // --- 3-Phase Small & Medium Commercial (10–80 kW) ---
  {
    id: "huawei-sun2000-10ktl-m1",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-10KTL-M1",
    type: "Hybrid / Storage Inverter",
    ratedPowerKw: 10,
    maxPowerKw: 11.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 16.9,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [140, 980],
    nominalDcVoltageV: 600,
    mpptCount: 2,
    inputsPerMppt: 1,
    totalDcInputs: 2,
    maxDcCurrentA: 27,
    maxEfficiencyPct: 98.6,
    euroEfficiencyPct: 98.1,
    dimensionsMm: [525, 470, 146],
    weightKg: 17.0,
    ipRating: "IP65",
    sourceRef: "Huawei FusionSolar M1 Datasheet 2024",
  },
  {
    id: "deye-sun-12k-sg04lp3",
    manufacturer: "Deye Inverter",
    model: "SUN-12K-SG04LP3-EU",
    type: "Hybrid / Storage Inverter",
    ratedPowerKw: 12,
    maxPowerKw: 13.2,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 19.1,
    maxDcVoltageV: 800,
    mpptVoltageRangeV: [200, 650],
    nominalDcVoltageV: 550,
    mpptCount: 2,
    inputsPerMppt: 2,
    totalDcInputs: 3,
    maxDcCurrentA: 39,
    maxEfficiencyPct: 97.6,
    euroEfficiencyPct: 97.0,
    dimensionsMm: [422, 702, 281],
    weightKg: 33.6,
    ipRating: "IP65",
    sourceRef: "Deye Three-Phase LV Hybrid Datasheet 2024",
  },
  {
    id: "sungrow-sg15rt",
    manufacturer: "Sungrow Power Supply",
    model: "SG15RT",
    type: "String Inverter",
    ratedPowerKw: 15,
    maxPowerKw: 16.5,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 23.9,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [160, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 2,
    inputsPerMppt: 2,
    totalDcInputs: 3,
    maxDcCurrentA: 37.5,
    maxEfficiencyPct: 98.5,
    euroEfficiencyPct: 98.1,
    dimensionsMm: [370, 480, 195],
    weightKg: 18.0,
    ipRating: "IP65",
    sourceRef: "Sungrow RT Series Commercial Datasheet 2024",
  },
  {
    id: "growatt-mid-25ktl3-x",
    manufacturer: "Growatt New Energy",
    model: "MID 25KTL3-X",
    type: "String Inverter",
    ratedPowerKw: 25,
    maxPowerKw: 27.5,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 39.7,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 2,
    inputsPerMppt: 2,
    totalDcInputs: 4,
    maxDcCurrentA: 64,
    maxEfficiencyPct: 98.8,
    euroEfficiencyPct: 98.5,
    dimensionsMm: [580, 435, 230],
    weightKg: 30.0,
    ipRating: "IP66",
    sourceRef: "Growatt MID Commercial Datasheet 2024",
  },
  {
    id: "huawei-sun2000-30ktl-m3",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-30KTL-M3",
    type: "String Inverter",
    ratedPowerKw: 30,
    maxPowerKw: 33.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 47.9,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 4,
    inputsPerMppt: 2,
    totalDcInputs: 8,
    maxDcCurrentA: 104,
    maxEfficiencyPct: 98.7,
    euroEfficiencyPct: 98.4,
    dimensionsMm: [640, 530, 270],
    weightKg: 43.0,
    ipRating: "IP66",
    sourceRef: "Huawei FusionSolar M3 Commercial Datasheet 2024",
  },
  {
    id: "huawei-sun2000-50ktl-m3",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-50KTL-M3",
    type: "String Inverter",
    ratedPowerKw: 50,
    maxPowerKw: 55.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 79.8,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 4,
    inputsPerMppt: 2,
    totalDcInputs: 8,
    maxDcCurrentA: 120,
    maxEfficiencyPct: 98.5,
    euroEfficiencyPct: 98.0,
    dimensionsMm: [640, 530, 270],
    weightKg: 49.0,
    ipRating: "IP66",
    sourceRef: "Huawei FusionSolar M3 Commercial Datasheet 2024",
  },
  {
    id: "deye-sun-50k-sg01hp3",
    manufacturer: "Deye Inverter",
    model: "SUN-50K-SG01HP3-EU-BM4",
    type: "Hybrid / Storage Inverter",
    ratedPowerKw: 50,
    maxPowerKw: 55.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 75.8,
    maxDcVoltageV: 1000,
    mpptVoltageRangeV: [150, 850],
    nominalDcVoltageV: 600,
    mpptCount: 4,
    inputsPerMppt: 2,
    totalDcInputs: 8,
    maxDcCurrentA: 144,
    maxEfficiencyPct: 97.6,
    euroEfficiencyPct: 97.0,
    dimensionsMm: [527, 894, 294],
    weightKg: 80.0,
    ipRating: "IP65",
    sourceRef: "Deye Commercial HV Hybrid Datasheet 2024",
  },
  {
    id: "sungrow-sg50cx-p2",
    manufacturer: "Sungrow Power Supply",
    model: "SG50CX-P2",
    type: "String Inverter",
    ratedPowerKw: 50,
    maxPowerKw: 50.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 75.8,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 5,
    inputsPerMppt: 2,
    totalDcInputs: 10,
    maxDcCurrentA: 150,
    maxEfficiencyPct: 98.5,
    euroEfficiencyPct: 98.3,
    dimensionsMm: [645, 575, 245],
    weightKg: 41.0,
    ipRating: "IP66",
    sourceRef: "Sungrow CX-P2 Commercial Datasheet 2024",
  },
  {
    id: "growatt-max-60ktl3-lv",
    manufacturer: "Growatt New Energy",
    model: "MAX 60KTL3 LV",
    type: "String Inverter",
    ratedPowerKw: 60,
    maxPowerKw: 66.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 96.6,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 6,
    inputsPerMppt: 2,
    totalDcInputs: 12,
    maxDcCurrentA: 150,
    maxEfficiencyPct: 98.8,
    euroEfficiencyPct: 98.4,
    dimensionsMm: [860, 600, 300],
    weightKg: 82.0,
    ipRating: "IP65",
    sourceRef: "Growatt MAX Commercial Datasheet 2024",
  },
  {
    id: "huawei-sun2000-80ktl-m2",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-80KTL-M2",
    type: "String Inverter",
    ratedPowerKw: 80,
    maxPowerKw: 88.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 128.0,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 8,
    inputsPerMppt: 2,
    totalDcInputs: 16,
    maxDcCurrentA: 240,
    maxEfficiencyPct: 98.8,
    euroEfficiencyPct: 98.6,
    dimensionsMm: [1035, 700, 365],
    weightKg: 88.0,
    ipRating: "IP66",
    sourceRef: "Huawei FusionSolar Commercial Datasheet 2024",
  },
  {
    id: "deye-sun-25k-g05",
    manufacturer: "Deye Inverter",
    model: "SUN-25K-G05",
    type: "String Inverter",
    ratedPowerKw: 25,
    maxPowerKw: 27.5,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 39.9,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 2,
    inputsPerMppt: 2,
    totalDcInputs: 4,
    maxDcCurrentA: 80,
    maxEfficiencyPct: 98.6,
    euroEfficiencyPct: 98.2,
    dimensionsMm: [362, 577, 215],
    weightKg: 26.0,
    ipRating: "IP65",
    sourceRef: "Deye SUN-25K-G05 On-Grid 3-Ph Datasheet (Accurate Pricelist)",
  },
  {
    id: "deye-sun-30k-g04",
    manufacturer: "Deye Inverter",
    model: "SUN-30K-G04",
    type: "String Inverter",
    ratedPowerKw: 30,
    maxPowerKw: 33.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 47.8,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 3,
    inputsPerMppt: 2,
    totalDcInputs: 6,
    maxDcCurrentA: 120,
    maxEfficiencyPct: 98.6,
    euroEfficiencyPct: 98.2,
    dimensionsMm: [362, 577, 215],
    weightKg: 27.0,
    ipRating: "IP65",
    sourceRef: "Deye SUN-30K-G04 On-Grid 3-Ph Datasheet (Accurate Pricelist)",
  },
  {
    id: "deye-sun-50k-g04",
    manufacturer: "Deye Inverter",
    model: "SUN-50K-G04",
    type: "String Inverter",
    ratedPowerKw: 50,
    maxPowerKw: 55.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 79.8,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 4,
    inputsPerMppt: 2,
    totalDcInputs: 8,
    maxDcCurrentA: 160,
    maxEfficiencyPct: 98.7,
    euroEfficiencyPct: 98.3,
    dimensionsMm: [647.5, 537, 303.5],
    weightKg: 44.5,
    ipRating: "IP65",
    sourceRef: "Deye SUN-50K-G04 On-Grid 3-Ph Datasheet (Accurate Pricelist)",
  },
  {
    id: "deye-sun-110k-g03",
    manufacturer: "Deye Inverter",
    model: "SUN-110K-G03",
    type: "String Inverter",
    ratedPowerKw: 110,
    maxPowerKw: 121.0,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 175.0,
    maxDcVoltageV: 1000,
    mpptVoltageRangeV: [200, 850],
    nominalDcVoltageV: 600,
    mpptCount: 6,
    inputsPerMppt: 2,
    totalDcInputs: 12,
    maxDcCurrentA: 240,
    maxEfficiencyPct: 98.8,
    euroEfficiencyPct: 98.3,
    dimensionsMm: [824, 516, 313],
    weightKg: 70.0,
    ipRating: "IP65",
    sourceRef: "Deye SUN-110K-G03 On-Grid 3-Ph Datasheet (Accurate Pricelist)",
  },
  // --- 3-Phase Large C&I (100–150 kW) ---
  {
    id: "huawei-sun2000-150k-mg0",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-150K-MG0-400V",
    type: "String Inverter",
    ratedPowerKw: 150,
    maxPowerKw: 165,
    acVoltage: "400 Vac 3-Ph (3W+N+PE)",
    maxAcCurrentA: 240.5,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 7,
    inputsPerMppt: 3,
    totalDcInputs: 21,
    maxDcCurrentA: 336, // total array current limit
    maxEfficiencyPct: 98.8,
    euroEfficiencyPct: 98.6,
    dimensionsMm: [1000, 710, 395],
    weightKg: 99.0,
    ipRating: "IP66",
    sourceRef: "Datasheet .OND file (Huawei Manufacturer 2024) — Mas Silueta Standard",
    ondFile: "SUN2000-150K-MG0-400Vac(20240724).OND",
  },
  {
    id: "sungrow-sg125hx",
    manufacturer: "Sungrow Power Supply",
    model: "SG125HX",
    type: "String Inverter",
    ratedPowerKw: 125,
    maxPowerKw: 125,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 180.5,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [180, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 6,
    inputsPerMppt: 2,
    totalDcInputs: 12,
    maxDcCurrentA: 180,
    maxEfficiencyPct: 98.6,
    euroEfficiencyPct: 98.3,
    dimensionsMm: [1029, 731, 363],
    weightKg: 85.0,
    ipRating: "IP66",
    sourceRef: "Sungrow Global Product Catalog 2024",
  },
  {
    id: "huawei-sun2000-100ktl-m2",
    manufacturer: "Huawei Technologies",
    model: "SUN2000-100KTL-M2",
    type: "String Inverter",
    ratedPowerKw: 100,
    maxPowerKw: 110,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 160.4,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [200, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 10,
    inputsPerMppt: 2,
    totalDcInputs: 20,
    maxDcCurrentA: 260,
    maxEfficiencyPct: 98.8,
    euroEfficiencyPct: 98.6,
    dimensionsMm: [1035, 700, 365],
    weightKg: 90.0,
    ipRating: "IP66",
    sourceRef: "Huawei FusionSolar Commercial Datasheet",
  },
  {
    id: "growatt-max-125ktl3-x",
    manufacturer: "Growatt New Energy",
    model: "MAX 125KTL3-X LV",
    type: "String Inverter",
    ratedPowerKw: 125,
    maxPowerKw: 137.5,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 199.3,
    maxDcVoltageV: 1100,
    mpptVoltageRangeV: [180, 1000],
    nominalDcVoltageV: 600,
    mpptCount: 10,
    inputsPerMppt: 2,
    totalDcInputs: 20,
    maxDcCurrentA: 320,
    maxEfficiencyPct: 98.7,
    euroEfficiencyPct: 98.4,
    dimensionsMm: [970, 640, 345],
    weightKg: 84.0,
    ipRating: "IP66",
    sourceRef: "Growatt Commercial Inverter Specifications",
  },
  {
    id: "sma-shp-150-20",
    manufacturer: "SMA Solar Technology",
    model: "Sunny Highpower PEAK3 SHP 150-20",
    type: "String Inverter",
    ratedPowerKw: 150,
    maxPowerKw: 150,
    acVoltage: "400 Vac 3-Ph",
    maxAcCurrentA: 216.5,
    maxDcVoltageV: 1500,
    mpptVoltageRangeV: [590, 1000],
    nominalDcVoltageV: 800,
    mpptCount: 1, // Centralized MPPT architecture
    inputsPerMppt: 12,
    totalDcInputs: 12,
    maxDcCurrentA: 240,
    maxEfficiencyPct: 99.1,
    euroEfficiencyPct: 98.8,
    dimensionsMm: [770, 830, 444],
    weightKg: 98.0,
    ipRating: "IP65",
    sourceRef: "SMA PEAK3 Technical Specification 2024",
  },
];

// ---------------------------------------------------------------------------
// 3. AUTHENTIC BATTERY SYSTEMS (BESS - C&I and Utility Scale)
// ---------------------------------------------------------------------------
export const AUTHENTIC_BATTERIES: BatterySpec[] = [
  {
    id: "huawei-luna2000-200kwh-2h1",
    manufacturer: "Huawei Technologies",
    model: "LUNA2000-200KWH-2H1",
    category: "Commercial & Industrial (C&I)",
    chemistry: "LFP (LiFePO4)",
    ratedCapacityKwh: 193.5,
    usableCapacityKwh: 193.5,
    continuousPowerKw: 100,
    nominalVoltageV: 720,
    cRate: "0.5C",
    dodPct: 100,
    cycleLife: 6500,
    roundTripEfficiencyPct: 95.0,
    coolingType: "Liquid Cooled",
    dimensionsMm: [1810, 2135, 1200],
    weightKg: 2950,
    ipRating: "IP66",
    fireSuppression: "Integrated Smart Aerosol & Deflagration Protection",
    sourceRef: "Huawei FusionSolar Smart String BESS Datasheet 2024",
  },
  {
    id: "byd-battery-box-commercial-c200",
    manufacturer: "BYD Energy",
    model: "Battery-Box Commercial C200",
    category: "Commercial & Industrial (C&I)",
    chemistry: "LFP (LiFePO4)",
    ratedCapacityKwh: 209.0,
    usableCapacityKwh: 198.0,
    continuousPowerKw: 100,
    nominalVoltageV: 768,
    cRate: "0.5C",
    dodPct: 95,
    cycleLife: 6000,
    roundTripEfficiencyPct: 94.5,
    coolingType: "HVAC Air Cooled",
    dimensionsMm: [1300, 2200, 1100],
    weightKg: 2450,
    ipRating: "IP55",
    fireSuppression: "FM200 / NOVEC1230 Clean Agent System",
    sourceRef: "BYD Energy Commercial Storage Specification",
  },
  {
    id: "catl-enerone-372kwh",
    manufacturer: "CATL",
    model: "EnerOne Liquid-Cooling Outdoor Cabinet",
    category: "Utility Scale",
    chemistry: "LFP (LiFePO4)",
    ratedCapacityKwh: 372.7,
    usableCapacityKwh: 372.7,
    continuousPowerKw: 186,
    nominalVoltageV: 1331.2,
    cRate: "0.5C / 1.0C",
    dodPct: 100,
    cycleLife: 8000,
    roundTripEfficiencyPct: 95.5,
    coolingType: "Liquid Cooled",
    dimensionsMm: [1300, 2300, 1300],
    weightKg: 3800,
    ipRating: "IP66",
    fireSuppression: "Dual-circuit Gas Fire Suppression & Venting",
    sourceRef: "CATL EnerOne Product Whitepaper & UL9540A Test Report",
  },
  {
    id: "sungrow-powerstack-st500cp",
    manufacturer: "Sungrow Power Supply",
    model: "PowerStack ST500CP-250HV",
    category: "Commercial & Industrial (C&I)",
    chemistry: "LFP (LiFePO4)",
    ratedCapacityKwh: 500.0,
    usableCapacityKwh: 480.0,
    continuousPowerKw: 250,
    nominalVoltageV: 1152,
    cRate: "0.5C",
    dodPct: 96,
    cycleLife: 7000,
    roundTripEfficiencyPct: 95.0,
    coolingType: "Liquid Cooled",
    dimensionsMm: [2600, 2200, 1400],
    weightKg: 5200,
    ipRating: "IP66",
    fireSuppression: "Perfluorohexanone (Novec 1230) Suppression System",
    sourceRef: "Sungrow PowerStack BESS Global Datasheet",
  },
];

// ---------------------------------------------------------------------------
// 4. LIVE CATALOG HYDRATION (PostgreSQL -> in-place mutable stores)
// ---------------------------------------------------------------------------
export const CATALOG_UPDATED_EVENT = "sonus-catalog-updated";

export function hydrateCatalogFromRemote(
  modules?: PVModuleSpec[],
  inverters?: InverterSpec[]
): void {
  if (Array.isArray(modules) && modules.length > 0) {
    AUTHENTIC_PV_MODULES.splice(0, AUTHENTIC_PV_MODULES.length, ...modules);
  }

  if (Array.isArray(inverters) && inverters.length > 0) {
    AUTHENTIC_INVERTERS.splice(0, AUTHENTIC_INVERTERS.length, ...inverters);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT));
  }
}

export function useCatalogVersion(): number {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const handleUpdated = () => setVersion((v) => v + 1);
    window.addEventListener(CATALOG_UPDATED_EVENT, handleUpdated);
    return () => window.removeEventListener(CATALOG_UPDATED_EVENT, handleUpdated);
  }, []);

  return version;
}

// ---------------------------------------------------------------------------
// 5. PARSER HELPERS FOR PVSYST .PAN AND .OND FILES
// ---------------------------------------------------------------------------

/**
 * Parses raw text from a PVsyst .PAN file into a structured PVModuleSpec.
 */
export function parsePanFile(content: string): Partial<PVModuleSpec> | null {
  try {
    const lines = content.split(/\r?\n/);
    const getVal = (key: string): string => {
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith(key + "=")) {
          return trimmed.substring(key.length + 1).trim();
        }
      }
      return "";
    };

    const manufacturer = getVal("Manufacturer") || "Custom PV";
    const model = getVal("Model") || "Custom Model";
    const width = parseFloat(getVal("Width")) || 1.134;
    const height = parseFloat(getVal("Height")) || 2.278;
    const depth = parseFloat(getVal("Depth")) || 0.035;
    const weight = parseFloat(getVal("Weight")) || 28.0;
    const pnom = parseFloat(getVal("PNom")) || 580.0;
    const vmp = parseFloat(getVal("Vmp")) || 42.0;
    const imp = parseFloat(getVal("Imp")) || 13.8;
    const voc = parseFloat(getVal("Voc")) || 50.0;
    const isc = parseFloat(getVal("Isc")) || 14.5;
    const bifacialFactor = parseFloat(getVal("BifacialityFactor")) || 0.0;
    const muPmp = parseFloat(getVal("muPmpReq")) || -0.29;
    const muVoc = parseFloat(getVal("muVocSpec")) || -124.0;
    const muIsc = parseFloat(getVal("muISC")) || 7.22;
    const vmax = parseFloat(getVal("VMaxIEC")) || 1500;

    return {
      id: `imported-${Date.now()}-${model.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
      manufacturer,
      model,
      series: "Imported .PAN",
      powerWp: pnom,
      cellType: "N-Type TOPCon",
      bifacial: bifacialFactor > 0.05,
      bifacialityFactor: bifacialFactor,
      widthMm: Math.round(width * 1000),
      heightMm: Math.round(height * 1000),
      depthMm: Math.round(depth * 1000),
      weightKg: weight,
      vmp,
      imp,
      voc,
      isc,
      efficiencyPct: parseFloat(((pnom / (width * height * 1000)) * 100).toFixed(2)),
      tempCoeffPmax: muPmp,
      tempCoeffVoc: muVoc < 0 && muVoc > -1 ? muVoc : parseFloat((muVoc / (voc * 10)).toFixed(3)),
      tempCoeffIsc: muIsc > 0 && muIsc < 1 ? muIsc : parseFloat((muIsc / (isc * 10)).toFixed(3)),
      maxSystemVoltage: vmax,
      maxSeriesFuse: Math.ceil(isc * 1.5 / 5) * 5,
      sourceRef: "User Uploaded .PAN File",
    };
  } catch (err) {
    console.error("Failed to parse PAN file:", err);
    return null;
  }
}

/**
 * Parses raw text from a PVsyst .OND file into a structured InverterSpec.
 */
export function parseOndFile(content: string): Partial<InverterSpec> | null {
  try {
    const lines = content.split(/\r?\n/);
    const getVal = (key: string): string => {
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith(key + "=")) {
          return trimmed.substring(key.length + 1).trim();
        }
      }
      return "";
    };

    const manufacturer = getVal("Manufacturer") || "Custom Inverter";
    const model = getVal("Model") || "Custom Model";
    const pnom = parseFloat(getVal("PNomConv")) || 100.0;
    const pmax = parseFloat(getVal("PMaxOUT")) || pnom * 1.1;
    const vout = parseFloat(getVal("VOutConv")) || 400.0;
    const vmppMin = parseFloat(getVal("VMppMin")) || 200.0;
    const vmppMax = parseFloat(getVal("VMPPMax")) || 1000.0;
    const vmax = parseFloat(getVal("VAbsMax")) || 1100.0;
    const imaxAc = parseFloat(getVal("IMaxAC")) || 160.0;
    const imaxDc = parseFloat(getVal("IMaxDC")) || 200.0;
    const nbMppt = parseInt(getVal("NbMPPT"), 10) || 6;
    const nbInputs = parseInt(getVal("NbInputs"), 10) || nbMppt * 2;
    const efficMax = parseFloat(getVal("EfficMax")) || 98.6;
    const efficEuro = parseFloat(getVal("EfficEuro")) || 98.3;
    const width = parseFloat(getVal("Width")) || 1.0;
    const height = parseFloat(getVal("Height")) || 0.7;
    const depth = parseFloat(getVal("Depth")) || 0.35;
    const weight = parseFloat(getVal("Weight")) || 80.0;

    return {
      id: `imported-${Date.now()}-${model.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
      manufacturer,
      model,
      type: "String Inverter",
      ratedPowerKw: pnom,
      maxPowerKw: pmax,
      acVoltage: `${vout.toFixed(0)} Vac 3-Ph`,
      maxAcCurrentA: imaxAc,
      maxDcVoltageV: vmax,
      mpptVoltageRangeV: [vmppMin, vmppMax],
      nominalDcVoltageV: 600,
      mpptCount: nbMppt,
      inputsPerMppt: Math.max(1, Math.round(nbInputs / nbMppt)),
      totalDcInputs: nbInputs,
      maxDcCurrentA: imaxDc,
      maxEfficiencyPct: efficMax,
      euroEfficiencyPct: efficEuro,
      dimensionsMm: [Math.round(width * 1000), Math.round(height * 1000), Math.round(depth * 1000)],
      weightKg: weight,
      ipRating: "IP66",
      sourceRef: "User Uploaded .OND File",
    };
  } catch (err) {
    console.error("Failed to parse OND file:", err);
    return null;
  }
}
