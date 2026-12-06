export interface SpeakerParams {
  fs: number;
  vas: number;
  qms: number;
  qes: number;
  qts: number;
  sd: number;
  xmax: number;
  re: number;
  le: number;
  bl?: number;
  mms?: number;
  cms?: number;
  pe?: number;
  xlim?: number;
  diaNominal?: string;
  zNominal?: number;
  pProg?: number;
  freqMin?: number;
  freqMax?: number;
  sens?: number;
  magWeight?: number;
  gapHeight?: number;
  vcDiameter?: number;
  vd?: number;
  driverVolDisplaced?: number; // L (Driver Volume Displaced)
  overallDiameter?: number;    // mm (Overall Diameter)
  baffleCutout?: number;       // mm (Baffle Hole Diameter)
  driverDepth?: number;        // mm (Mounting Depth)
}

export type VentedAlignmentType = 'QB3' | 'B4' | 'SBB4' | 'B6' | 'COMPACT';
export type Bandpass6Topology = 'parallel' | 'series';
export type DampingType = 'none' | 'light' | 'moderate' | 'heavy';

export interface PassiveRadiatorExportData {
  prTuning: 'port' | 'radiator';
  prDia: number;
  prVas: number;
  prFs: number;
  prMms: number;
  prFbNatural: number;
  prMasaAnadidaG: number;
}

export interface CalculatedSealed {
  valid: boolean;
  Vb: number;
  Fc: number;
  Qtc: number;
  F3: number;
}

export interface CalculatedPorted {
  valid: boolean;
  Vb: number;
  Fb: number;
  F3: number;
  Fs: number;
  Qts: number;
  Vas: number;
  alignment: string;
  activeHpEnabled?: boolean;
  hpFx?: number;
  hpQx?: number;
  clampedToMinVol?: boolean;
}

export interface CalculatedBandpass {
  valid: boolean;
  order: 4 | 6;
  Vf: number;
  Vr: number;
  Fb: number;
  F0?: number;
  delta_f?: number;
  Fl?: number;
  Fh?: number;
  topology?: Bandpass6Topology;
  df?: number;
  qtPrime?: number;
}


export interface WoodCutPiece {
  name: string;
  qty: number;
  dimensions: string;
}

export type WoodShape = 'rectangular' | 'trapezoidal';

export interface WoodCabinetData {
  valid: boolean;
  vNeto: number;
  vTotal: number;
  vExtra: number;
  hInt: number;
  wInt: number;
  dInt: number;
  dTrapTopInt?: number;
  dTrapBotInt?: number;
  wFrontInt?: number;
  wRearInt?: number;
  hExt: number;
  wExt: number;
  dExt: number;
  dTrapTopExt?: number;
  dTrapBotExt?: number;
  wFrontExt?: number;
  wRearExt?: number;
  trapAngleDeg?: number;
  thickness: number;
  dMid?: number;
  hMid?: number;
  pieces: WoodCutPiece[];
}

export interface CustomDriver {
  id: string;
  brand: string;
  model: string;
  params: SpeakerParams;
  isCustom: boolean;
}

export interface CustomMidrange {
  id: string;
  brand: string;
  model: string;
  params: MidrangeParams;
}

export interface CustomTweeter {
  id: string;
  brand: string;
  model: string;
  params: TweeterParams;
}

export interface PortSuggestionOption {
  numPorts: number;
  diameter: number;
  length: number;
  isCustom: boolean;
  vPeak?: number;
  areaRatio?: number;
}

export type PortSuggestions = {
  valid: false;
  reason: string;
} | {
  valid: true;
  dMin: number;
  options: PortSuggestionOption[];
};

export interface FilterComponents2Way {
  c1: number | null;
  l1: number | null;
  c2?: number;
  l2?: number;
}

export interface FilterComponents3WayBP {
  c_hp?: number | null;
  l_hp?: number | null;
  l_lp?: number | null;
  c_lp?: number | null;
  c1_hp?: number;
  c2_hp?: number;
  l1_hp?: number;
  l2_hp?: number;
  c1_lp?: number;
  c2_lp?: number;
  l1_lp?: number;
  l2_lp?: number;
}

export type CrossoverResult = {
  ways: '1way';
  type: string;
  hp: null;
  lp: FilterComponents2Way;
} | {
  ways: '2way';
  type: string;
  hp: FilterComponents2Way;
  lp: FilterComponents2Way;
} | {
  ways: '3way';
  type: string;
  hp: FilterComponents2Way;
  bp: FilterComponents3WayBP;
  lp: FilterComponents2Way;
};

export interface MidrangeParams {
  fs: number;
  vas: number;
  qts: number;
  targetQtc: number;
  re: number;
  le: number;
  sens: number;
  zNominal: number;
  pe: number;
}

export interface TweeterParams {
  fs: number;
  re: number;
  le: number;
  sens: number;
  zNominal: number;
  pe: number;
}

export interface CrossoverExportData {
  crossoverWays: '1way' | '2way' | '3way';
  crossoverType: string;
  fc: number;
  fcLow: number;
  fcHigh: number;
  zTweeter: number;
  zMidrange: number;
  zWoofer: number;
  enableZobel: boolean;
  re: number;
  le: number;
  enableLPad: boolean;
  attenuation: number;
  zLoad: number;
  xoverResults: CrossoverResult | null;
  zobelResults: { rz: number; cz: number } | null;
  lpadResults: { r1: number; r2: number } | null;
  midParams?: MidrangeParams;
  tweeterParams?: TweeterParams;
}

export interface DatabaseWoofer {
  ID?: string | number;
  Model?: string;
  "Company ID": number;
  Vas?: number;
  Sd?: number;
  Xlin?: number;
  Le?: number;
  Mms?: number;
  Cms?: number;
  Xmech?: number;
  "Dimen A1"?: number;
  "Dimen C1"?: number;
  "Dimen G"?: number;
  "P-Vd"?: number;
  "M-Vd"?: number;
  Fs?: number;
  Qms?: number;
  Qes?: number;
  Qts?: number;
  Re?: number;
  Pe?: number;
  BL?: number;
  Z?: number;
  SPL1?: number;
  SPL2?: number;
  _isCustom?: boolean;
  _customBrand?: string;
  _rawParams?: SpeakerParams;
}

export interface DatabaseTweeter {
  ID?: string | number;
  Model?: string;
  "Company ID": number;
  Notes?: string;
  Fs?: number;
  Qms?: number;
  Qes?: number;
  Qts?: number;
  Vas?: number;
  Re?: number;
  Le?: number;
  Z?: number;
  Pe?: number;
  SPL1?: number;
  SPL2?: number;
  _isCustom?: boolean;
  _customBrand?: string;
  _rawParams?: TweeterParams;
}


