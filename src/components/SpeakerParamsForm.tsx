import React, { useState, useEffect } from 'react';
import type { SpeakerParams, CustomDriver, DatabaseWoofer, DatabaseTweeter, CustomMidrange, CustomTweeter } from '../types';
import { type Lang, translate } from '../utils/translations';
import { calcAutoParams } from '../wasm/index.ts';
import { type UnitSystem, convertTo, convertFrom, getUnitLabel } from '../utils/units';
import { NumericInput } from './NumericInput';

interface SpeakerParamsFormProps {
  lang: Lang;
  unitSystem: UnitSystem;
  params: SpeakerParams;
  onParamsChange: (newParams: SpeakerParams) => void;
  driverConfig: string;
  onDriverConfigChange: (config: string) => void;
  validationError: string | null;
  preset: string;
  onPresetChange: (presetId: string, params: SpeakerParams | null) => void;
  customDrivers?: CustomDriver[];
  onCustomDriversChange?: (drivers: CustomDriver[]) => void;

  crossoverWays: number;
  setCrossoverWays: (ways: number) => void;
  midFs: number;
  setMidFs: (val: number) => void;
  midVas: number;
  setMidVas: (val: number) => void;
  midQts: number;
  setMidQts: (val: number) => void;
  midTargetQtc: number;
  setMidTargetQtc: (val: number) => void;
  midRe: number;
  setMidRe: (val: number) => void;
  midLe: number;
  setMidLe: (val: number) => void;
  midSens: number;
  setMidSens: (val: number) => void;
  midPe: number;
  setMidPe: (val: number) => void;
  zMidrange: number;
  setZMidrange: (val: number) => void;

  tweeterFs: number;
  setTweeterFs: (val: number) => void;
  tweeterRe: number;
  setTweeterRe: (val: number) => void;
  tweeterLe: number;
  setTweeterLe: (val: number) => void;
  tweeterSens: number;
  setTweeterSens: (val: number) => void;
  tweeterPe: number;
  setTweeterPe: (val: number) => void;
  zTweeter: number;
  setZTweeter: (val: number) => void;

  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  panelStyle?: React.CSSProperties;
}

const RHO_C2 = 141343; // rho * c^2 (1.2 kg/m^3 * 343.2^2 m^2/s^2)

function estimateMissingTS(p: SpeakerParams): Partial<SpeakerParams> {
  const est: Partial<SpeakerParams> = {};
  const qms = p.qms && p.qms > 0 ? p.qms : 0;
  const qes = p.qes && p.qes > 0 ? p.qes : 0;
  const qts = p.qts && p.qts > 0 ? p.qts : 0;

  if (!qts && qms && qes) {
    est.qts = Math.round(((qms * qes) / (qms + qes)) * 1000) / 1000;
  } else if (!qms && qts && qes && qes > qts) {
    est.qms = Math.round(((qts * qes) / (qes - qts)) * 100) / 100;
  } else if (!qes && qts && qms && qms > qts) {
    est.qes = Math.round(((qts * qms) / (qms - qts)) * 1000) / 1000;
  }

  let sd = p.sd && p.sd > 0 ? p.sd : 0;
  let xmax = p.xmax && p.xmax > 0 ? p.xmax : 0;
  const vd = p.vd && p.vd > 0 ? p.vd : 0;

  if (!sd && vd && xmax) {
    sd = Math.round((vd / (xmax / 10)) * 10) / 10;
    est.sd = sd;
  }
  if (!xmax && vd && sd) {
    xmax = Math.round(((vd / sd) * 10) * 100) / 100;
    est.xmax = xmax;
  }
  if (!vd && sd && xmax) {
    est.vd = Math.round(sd * (xmax / 10) * 10) / 10;
  }

  if ((!p.vas || p.vas <= 0) && p.cms && p.cms > 0 && sd > 0) {
    const vasCalc = RHO_C2 * (p.cms / 1000) * Math.pow(sd / 10000, 2) * 1000;
    est.vas = Math.round(vasCalc * 100) / 100;
  }

  if ((!p.fs || p.fs <= 0) && p.mms && p.mms > 0 && p.cms && p.cms > 0) {
    const fsCalc = 1 / (2 * Math.PI * Math.sqrt((p.mms / 1000) * (p.cms / 1000)));
    est.fs = Math.round(fsCalc * 10) / 10;
  }

  return est;
}

const UNIT_TYPES: Record<string, 'volume' | 'volume_small' | 'length' | 'length_small' | 'area'> = {
  vas: 'volume',
  sd: 'area',
  xmax: 'length_small',
  gapHeight: 'length_small',
  vcDiameter: 'length_small',
  vd: 'volume_small',
  driverVolDisplaced: 'volume',
  overallDiameter: 'length_small',
  baffleCutout: 'length_small',
  driverDepth: 'length_small',
};

export const SpeakerParamsForm: React.FC<SpeakerParamsFormProps> = ({
  lang,
  unitSystem,
  params,
  onParamsChange,
  driverConfig,
  onDriverConfigChange,
  validationError,
  preset,
  onPresetChange,
  customDrivers = [],
  onCustomDriversChange = () => {},

  crossoverWays,
  setCrossoverWays,
  midFs,
  setMidFs,
  midVas,
  setMidVas,
  midQts,
  setMidQts,
  midTargetQtc,
  setMidTargetQtc,
  midRe,
  setMidRe,
  midLe,
  setMidLe,
  midSens,
  setMidSens,
  midPe,
  setMidPe,
  zMidrange,
  setZMidrange,
  tweeterFs,
  setTweeterFs,
  tweeterRe,
  setTweeterRe,
  tweeterLe,
  setTweeterLe,
  tweeterSens,
  setTweeterSens,
  tweeterPe,
  setTweeterPe,
  zTweeter,
  setZTweeter,
  isCollapsed = false,
  onToggleCollapse,
  panelStyle,
}) => {
  const t = (text: string) => translate(text, lang);
  const [proMode, setProMode] = useState(false);

  // Lógica de base de datos de altavoces
  const [driversDb, setDriversDb] = useState<{ companies: Record<number, string>; woofers: DatabaseWoofer[]; tweeters: DatabaseTweeter[] } | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const searchRef = React.useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const activeRef = React.useRef<HTMLLIElement | null>(null);

  // Estado selector y modelos personalizados para Midrange y Tweeter
  const [customMidranges, setCustomMidranges] = useState<CustomMidrange[]>(() => {
    try {
      const saved = localStorage.getItem('acousticlab_custom_midranges');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [customTweeters, setCustomTweeters] = useState<CustomTweeter[]>(() => {
    try {
      const saved = localStorage.getItem('acousticlab_custom_tweeters');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  const [midExpanded, setMidExpanded] = useState(false);
  const [midSelectorTab, setMidSelectorTab] = useState<'list' | 'manual'>('list');
  const [midSelectedBrand, setMidSelectedBrand] = useState('');
  const [midSearchQuery, setMidSearchQuery] = useState('');
  const [showMidDropdown, setShowMidDropdown] = useState(false);
  const midSearchRef = React.useRef<HTMLDivElement>(null);
  const [midSaveBrand, setMidSaveBrand] = useState('');
  const [midSaveModel, setMidSaveModel] = useState('');

  const [twExpanded, setTwExpanded] = useState(false);
  const [twSelectorTab, setTwSelectorTab] = useState<'list' | 'manual'>('list');
  const [twSelectedBrand, setTwSelectedBrand] = useState('');
  const [twSearchQuery, setTwSearchQuery] = useState('');
  const [showTwDropdown, setShowTwDropdown] = useState(false);
  const twSearchRef = React.useRef<HTMLDivElement>(null);
  const [twSaveBrand, setTwSaveBrand] = useState('');
  const [twSaveModel, setTwSaveModel] = useState('');

  // Computar brandsList dinámicamente combinando marcas oficiales y personalizadas
  const brandsList = React.useMemo(() => {
    const brandsSet = new Set<string>();
    
    // Añadir marcas oficiales
    if (driversDb) {
      driversDb.woofers.forEach((w: DatabaseWoofer) => {
        const brand = driversDb.companies[w["Company ID"]];
        if (brand) brandsSet.add(brand);
      });
    }
    
    // Añadir marcas personalizadas
    customDrivers.forEach(cd => {
      if (cd.brand) brandsSet.add(cd.brand);
    });
    
    return Array.from(brandsSet).sort();
  }, [driversDb, customDrivers]);

  // Cargar base de datos al montar
  useEffect(() => {
    const loadDrivers = async () => {
      setLoadingDb(true);
      try {
        const response = await fetch('/driverdb.json');
        if (!response.ok) throw new Error('No se pudo cargar la base de datos');
        const data = await response.json();
        
        const companiesMap: Record<number, string> = {};
        if (data.companies) {
          data.companies.forEach((c: { ID: number; Company: string }) => {
            companiesMap[c.ID] = c.Company;
          });
        }
        
        const validWoofers = (data.woofers || []).filter((w: DatabaseWoofer) => 
          w.Model && w.Model.trim() && w.Fs && w.Fs > 0 && w.Vas && w.Vas > 0 && w.Qts && w.Qts > 0
        );

        const validTweeters = (data.tweeters || []).filter((tw: DatabaseTweeter) =>
          tw.Model && tw.Model.trim() && tw.Fs && tw.Fs > 0
        );
        
        setDriversDb({
          companies: companiesMap,
          woofers: validWoofers,
          tweeters: validTweeters,
        });
      } catch (err) {
        console.error('Error al cargar la base de datos de drivers:', err);
      } finally {
        setLoadingDb(false);
      }
    };
    loadDrivers();
  }, []);

  // Cerrar dropdown al hacer click fuera
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
      if (midSearchRef.current && !midSearchRef.current.contains(event.target as Node)) {
        setShowMidDropdown(false);
      }
      if (twSearchRef.current && !twSearchRef.current.contains(event.target as Node)) {
        setShowTwDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Marcas disponibles para Medios (drivers con Fs >= 60 Hz + personalizados)
  const midBrandsList = React.useMemo(() => {
    const set = new Set<string>();
    if (driversDb) {
      driversDb.woofers.forEach(w => {
        if ((w.Fs || 0) >= 60) {
          const brand = driversDb.companies[w["Company ID"]];
          if (brand) set.add(brand);
        }
      });
    }
    customMidranges.forEach(cm => { if (cm.brand) set.add(cm.brand); });
    return Array.from(set).sort();
  }, [driversDb, customMidranges]);

  // Lista filtrada de Medios
  const filteredMidranges = React.useMemo(() => {
    const queryTokens = midSearchQuery.toLowerCase().replace(/[-/]/g, ' ').split(/\s+/).filter(Boolean);
    if (!midSelectedBrand && queryTokens.length === 0) return [];

    type MidCandidate = {
      id: string;
      brand: string;
      model: string;
      fs: number;
      vas: number;
      qts: number;
      re: number;
      le: number;
      z: number;
      sens: number;
      pe: number;
      targetQtc?: number;
      isCustom?: boolean;
    };

    const list: MidCandidate[] = [];
    customMidranges.forEach(cm => {
      list.push({
        id: cm.id,
        brand: cm.brand,
        model: cm.model,
        fs: cm.params.fs,
        vas: cm.params.vas,
        qts: cm.params.qts,
        re: cm.params.re,
        le: cm.params.le,
        z: cm.params.zNominal,
        sens: cm.params.sens,
        pe: cm.params.pe,
        targetQtc: cm.params.targetQtc,
        isCustom: true,
      });
    });

    if (driversDb) {
      driversDb.woofers.forEach(w => {
        if ((w.Fs || 0) < 60 && queryTokens.length === 0) return;
        const brand = driversDb.companies[w["Company ID"]] || 'Genérico';
        list.push({
          id: String(w.ID ?? `${brand}_${w.Model}`),
          brand,
          model: w.Model || '',
          fs: w.Fs || 120,
          vas: w.Vas ? Math.round(w.Vas * 1000 * 100) / 100 : 5,
          qts: w.Qts || 0.45,
          re: w.Re && w.Re > 0 ? w.Re : 6.2,
          le: w.Le && w.Le > 0 ? Math.round(w.Le * 1000 * 1000) / 1000 : 0.4,
          z: w.Z && w.Z > 0 ? w.Z : 8,
          sens: (w.SPL1 && w.SPL1 > 0) ? w.SPL1 : ((w.SPL2 && w.SPL2 > 0) ? w.SPL2 : 91),
          pe: w.Pe && w.Pe > 0 ? w.Pe : 60,
        });
      });
    }

    let pool = midSelectedBrand ? list.filter(item => item.brand === midSelectedBrand) : list;
    if (midSelectedBrand) {
      pool = [...pool].sort((a, b) => a.model.toLowerCase().localeCompare(b.model.toLowerCase()));
    }

    const out: Array<MidCandidate & { displayName: string }> = [];
    for (const item of pool) {
      if (queryTokens.length > 0) {
        const target = `${item.brand} ${item.model}`.toLowerCase().replace(/[-/]/g, ' ');
        if (!queryTokens.every(tok => target.includes(tok))) continue;
      }
      out.push({
        ...item,
        displayName: midSelectedBrand ? item.model : `${item.brand} ${item.model}`,
      });
      if (out.length >= (midSelectedBrand ? 100 : 30)) break;
    }
    return out;
  }, [driversDb, customMidranges, midSelectedBrand, midSearchQuery]);

  const handleSaveCustomMidrange = () => {
    if (!midSaveBrand.trim() || !midSaveModel.trim()) {
      alert(t("Por favor introduce Marca y Modelo."));
      return;
    }
    const newMid: CustomMidrange = {
      id: 'custom_mid_' + Date.now(),
      brand: midSaveBrand.trim(),
      model: midSaveModel.trim(),
      params: {
        fs: midFs,
        vas: midVas,
        qts: midQts,
        targetQtc: midTargetQtc,
        re: midRe,
        le: midLe,
        sens: midSens,
        zNominal: zMidrange,
        pe: midPe,
      },
    };
    const next = [...customMidranges, newMid];
    setCustomMidranges(next);
    try { localStorage.setItem('acousticlab_custom_midranges', JSON.stringify(next)); } catch { /* ignore */ }
    setMidSelectedBrand(newMid.brand);
    setMidSearchQuery(newMid.model);
    setMidSelectorTab('list');
  };

  // Marcas disponibles para Tweeters / Drivers de Agudos
  const twBrandsList = React.useMemo(() => {
    const set = new Set<string>();
    if (driversDb) {
      driversDb.tweeters.forEach(tw => {
        const brand = driversDb.companies[tw["Company ID"]];
        if (brand) set.add(brand);
      });
    }
    customTweeters.forEach(ct => { if (ct.brand) set.add(ct.brand); });
    return Array.from(set).sort();
  }, [driversDb, customTweeters]);

  // Lista filtrada de Tweeters / Drivers de Agudos
  const filteredTweeters = React.useMemo(() => {
    const queryTokens = twSearchQuery.toLowerCase().replace(/[-/]/g, ' ').split(/\s+/).filter(Boolean);
    if (!twSelectedBrand && queryTokens.length === 0) return [];

    type TwCandidate = {
      id: string;
      brand: string;
      model: string;
      fs: number;
      re: number;
      le: number;
      z: number;
      sens: number;
      pe: number;
      isCustom?: boolean;
    };

    const list: TwCandidate[] = [];
    customTweeters.forEach(ct => {
      list.push({
        id: ct.id,
        brand: ct.brand,
        model: ct.model,
        fs: ct.params.fs,
        re: ct.params.re,
        le: ct.params.le,
        z: ct.params.zNominal,
        sens: ct.params.sens,
        pe: ct.params.pe,
        isCustom: true,
      });
    });

    if (driversDb) {
      driversDb.tweeters.forEach(tw => {
        const brand = driversDb.companies[tw["Company ID"]] || 'Genérico';
        list.push({
          id: String(tw.ID ?? `${brand}_${tw.Model}`),
          brand,
          model: tw.Model || '',
          fs: tw.Fs || 1200,
          re: tw.Re && tw.Re > 0 ? tw.Re : 6.4,
          le: tw.Le && tw.Le > 0 ? Math.round(tw.Le * 1000 * 1000) / 1000 : 0.08,
          z: tw.Z && tw.Z > 0 ? tw.Z : 8,
          sens: (tw.SPL1 && tw.SPL1 > 0) ? tw.SPL1 : ((tw.SPL2 && tw.SPL2 > 0) ? tw.SPL2 : 92),
          pe: tw.Pe && tw.Pe > 0 ? tw.Pe : 50,
        });
      });
    }

    let pool = twSelectedBrand ? list.filter(item => item.brand === twSelectedBrand) : list;
    if (twSelectedBrand) {
      pool = [...pool].sort((a, b) => a.model.toLowerCase().localeCompare(b.model.toLowerCase()));
    }

    const out: Array<TwCandidate & { displayName: string }> = [];
    for (const item of pool) {
      if (queryTokens.length > 0) {
        const target = `${item.brand} ${item.model}`.toLowerCase().replace(/[-/]/g, ' ');
        if (!queryTokens.every(tok => target.includes(tok))) continue;
      }
      out.push({
        ...item,
        displayName: twSelectedBrand ? item.model : `${item.brand} ${item.model}`,
      });
      if (out.length >= (twSelectedBrand ? 100 : 30)) break;
    }
    return out;
  }, [driversDb, customTweeters, twSelectedBrand, twSearchQuery]);

  const handleSaveCustomTweeter = () => {
    if (!twSaveBrand.trim() || !twSaveModel.trim()) {
      alert(t("Por favor introduce Marca y Modelo."));
      return;
    }
    const newTw: CustomTweeter = {
      id: 'custom_tw_' + Date.now(),
      brand: twSaveBrand.trim(),
      model: twSaveModel.trim(),
      params: {
        fs: tweeterFs,
        re: tweeterRe,
        le: tweeterLe,
        sens: tweeterSens,
        zNominal: zTweeter,
        pe: tweeterPe,
      },
    };
    const next = [...customTweeters, newTw];
    setCustomTweeters(next);
    try { localStorage.setItem('acousticlab_custom_tweeters', JSON.stringify(next)); } catch { /* ignore */ }
    setTwSelectedBrand(newTw.brand);
    setTwSearchQuery(newTw.model);
    setTwSelectorTab('list');
  };


  // Estado para la pestaña de driver activa (estilo Chrome)
  const [driverTab, setDriverTab] = useState<'view' | 'edit'>('view');

  // Estados para guardar/editar driver personalizado
  const [saveBrand, setSaveBrand] = useState('');
  const [saveModel, setSaveModel] = useState('');
  const [showBrandDropdown, setShowBrandDropdown] = useState(false);
  const [brandActiveIndex, setBrandActiveIndex] = useState(-1);
  const brandSearchRef = React.useRef<HTMLDivElement>(null);

  const filteredBrands = React.useMemo(() => {
    const q = saveBrand.trim().toLowerCase();
    if (!q) return brandsList.slice(0, 50);
    return brandsList
      .filter(b => b.toLowerCase().includes(q))
      .slice(0, 50);
  }, [brandsList, saveBrand]);

  useEffect(() => {
    const handleClickOutsideBrand = (event: MouseEvent) => {
      if (brandSearchRef.current && !brandSearchRef.current.contains(event.target as Node)) {
        setShowBrandDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutsideBrand);
    return () => document.removeEventListener('mousedown', handleClickOutsideBrand);
  }, []);

  // Identificar si el driver actual es personalizado
  const currentCustomDriver = React.useMemo(() => {
    return customDrivers.find(d => d.id === preset);
  }, [customDrivers, preset]);

  // Precargar marca y modelo al cambiar a la pestaña de edición
  useEffect(() => {
    if (driverTab === 'edit') {
      if (currentCustomDriver) {
        setSaveBrand(currentCustomDriver.brand);
        setSaveModel(currentCustomDriver.model);
      } else {
        setSaveBrand(selectedBrand || '');
        setSaveModel(searchQuery || '');
      }
    }
  }, [driverTab, currentCustomDriver, selectedBrand, searchQuery]);

  // Guardar altavoz actual como personalizado
  const handleSaveCustomDriver = () => {
    if (!saveBrand.trim() || !saveModel.trim()) {
      alert(t("Por favor introduce Marca y Modelo."));
      return;
    }

    if (!params.fs || params.fs <= 0 || !params.vas || params.vas <= 0) {
      alert(t("Por favor completa los parámetros mínimos (Fs y Vas) con valores mayores que cero."));
      return;
    }

    // Calcular Qts si falta pero existen Qms y Qes
    let finalQts = params.qts || 0;
    if (finalQts <= 0 && params.qms && params.qes) {
      finalQts = Math.round((params.qms * params.qes) / (params.qms + params.qes) * 1000) / 1000;
    }

    if (finalQts <= 0) {
      alert(t("Por favor introduce Qts o provee Qms y Qes para auto-calcularlo."));
      return;
    }

    const newDriver: CustomDriver = {
      id: 'custom_' + Date.now(),
      brand: saveBrand.trim(),
      model: saveModel.trim(),
      params: { ...params, qts: finalQts },
      isCustom: true
    };

    onCustomDriversChange([...customDrivers, newDriver]);
    onPresetChange(newDriver.id, newDriver.params);
    setSearchQuery(`${newDriver.brand} ${newDriver.model}`);
    setSelectedBrand(newDriver.brand);
    setDriverTab('view');
    alert(t("Altavoz guardado correctamente en tu base de datos local."));
  };

  // Actualizar parámetros del altavoz personalizado seleccionado
  const handleUpdateCustomDriver = () => {
    if (!currentCustomDriver) return;
    const newBrand = saveBrand.trim();
    const newModel = saveModel.trim();
    if (!newBrand || !newModel) {
      alert(t("Por favor introduce Marca y Modelo."));
      return;
    }
    
    // Calcular Qts si falta pero existen Qms y Qes
    let finalQts = params.qts || 0;
    if (finalQts <= 0 && params.qms && params.qes) {
      finalQts = Math.round((params.qms * params.qes) / (params.qms + params.qes) * 1000) / 1000;
    }

    const updatedList = customDrivers.map(d => 
      d.id === currentCustomDriver.id 
        ? {
            ...d,
            brand: newBrand,
            model: newModel,
            params: { ...params, qts: finalQts || d.params.qts },
          } 
        : d
    );

    onCustomDriversChange(updatedList);
    setSelectedBrand(newBrand);
    setSearchQuery(newModel);
    alert(t("Parámetros actualizados correctamente para el altavoz " + newBrand + " " + newModel + "."));
  };

  // Eliminar altavoz personalizado seleccionado
  const handleDeleteCustomDriver = () => {
    if (!currentCustomDriver) return;
    if (window.confirm(t("¿Seguro que deseas eliminar este altavoz personalizado?"))) {
      onCustomDriversChange(customDrivers.filter(d => d.id !== currentCustomDriver.id));
      onPresetChange('', null);
      setSearchQuery('');
    }
  };

  // Mapear campos de la base de datos a SpeakerParams
  const mapDriverToSpeakerParams = (driver: DatabaseWoofer): SpeakerParams => {
    if (driver._isCustom && driver._rawParams) {
      return { ...driver._rawParams };
    }
    return {
      fs: driver.Fs || 0,
      vas: driver.Vas ? Math.round(driver.Vas * 1000 * 100) / 100 : 0, // m³ a litros
      qms: driver.Qms || 0,
      qes: driver.Qes || 0,
      qts: driver.Qts || 0,
      sd: driver.Sd ? Math.round(driver.Sd * 10000 * 10) / 10 : 0, // m² a cm²
      xmax: driver.Xlin ? Math.round(driver.Xlin * 1000 * 100) / 100 : 0, // m a mm
      re: driver.Re || 0,
      le: driver.Le ? Math.round(driver.Le * 1000 * 100) / 100 : 0, // H a mH
      bl: driver.BL || undefined,
      mms: driver.Mms ? Math.round(driver.Mms * 1000 * 10) / 10 : undefined,
      cms: driver.Cms ? Math.round(driver.Cms * 1000 * 100) / 100 : undefined,
      pe: driver.Pe || undefined,
      xlim: driver.Xmech ? Math.round(driver.Xmech * 1000 * 10) / 10 : undefined,
      diaNominal: driver["Dimen A1"] ? `${Math.round(driver["Dimen A1"] * 39.3701)}" (${Math.round(driver["Dimen A1"] * 1000)} mm)` : undefined,
      zNominal: driver.Z || undefined,
      sens: driver.SPL1 || undefined,
      vd: driver["P-Vd"] ? Math.round(driver["P-Vd"] * 1000000 * 10) / 10 : undefined,
      driverVolDisplaced: driver["M-Vd"] ? Math.round(driver["M-Vd"] * 1000 * 100) / 100 : undefined,
      overallDiameter: driver["Dimen A1"] ? Math.round(driver["Dimen A1"] * 1000 * 10) / 10 : undefined,
      baffleCutout: driver["Dimen C1"] ? Math.round(driver["Dimen C1"] * 1000 * 10) / 10 : undefined,
      driverDepth: driver["Dimen G"] ? Math.round(driver["Dimen G"] * 1000 * 10) / 10 : undefined,
    };
  };

  // Filtrar los woofers basados en la marca y la consulta de búsqueda
  const filteredDrivers = React.useMemo(() => {
    // Mapear los customDrivers al formato de woofers de la DB
    const mappedCustomWoofers: DatabaseWoofer[] = customDrivers.map(cd => {
      return {
        ID: cd.id,
        Model: cd.model,
        "Company ID": -1, // Ficticio
        _customBrand: cd.brand,
        _isCustom: true,
        _rawParams: cd.params,
        Fs: cd.params.fs,
        Vas: cd.params.vas / 1000, // De litros a m³
        Qms: cd.params.qms,
        Qes: cd.params.qes,
        Qts: cd.params.qts,
        Sd: cd.params.sd / 10000, // De cm² a m²
        Xlin: cd.params.xmax / 1000, // De mm a m
        Re: cd.params.re,
        Le: cd.params.le / 1000, // De mH a H
        BL: cd.params.bl,
        Mms: cd.params.mms ? cd.params.mms / 1000 : undefined,
        Cms: cd.params.cms ? cd.params.cms / 1000 : undefined,
        Pe: cd.params.pe,
        Xmech: cd.params.xlim ? cd.params.xlim / 1000 : undefined,
        Z: cd.params.zNominal,
        SPL1: cd.params.sens,
        "Dimen A1": cd.params.diaNominal ? (parseFloat(cd.params.diaNominal) / 39.3701 || undefined) : undefined,
        "P-Vd": cd.params.vd ? cd.params.vd / 1000000 : undefined,
      };
    });

    const officialWoofers = driversDb ? driversDb.woofers : [];
    const allWoofers: DatabaseWoofer[] = [...mappedCustomWoofers, ...officialWoofers];
    
    // Normalizar la consulta de búsqueda dividiéndola en palabras y limpiando guiones/barras
    const queryTokens = searchQuery
      .toLowerCase()
      .replace(/[-/]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
      
    // Si no hay marca seleccionada Y tampoco hay búsqueda, no mostramos nada
    if (!selectedBrand && queryTokens.length === 0) return [];
    
    // 1. Obtener los woofers correspondientes a la marca (si hay una)
    let brandWoofers = allWoofers;
    if (selectedBrand) {
      brandWoofers = allWoofers.filter(w => {
        const brand = w._isCustom ? w._customBrand : (driversDb ? driversDb.companies[w["Company ID"]] : '');
        return brand === selectedBrand;
      });
      
      // 2. Ordenar alfabéticamente por nombre de modelo
      brandWoofers.sort((a, b) => {
        const modelA = (a.Model || '').toLowerCase();
        const modelB = (b.Model || '').toLowerCase();
        return modelA.localeCompare(modelB);
      });
    }
    
    // 3. Filtrar y aplicar límite
    const results: Array<{ driver: DatabaseWoofer; brand: string; displayName: string }> = [];
    for (const w of brandWoofers) {
      const isCustom = w._isCustom;
      const brand = (isCustom ? w._customBrand : (driversDb ? driversDb.companies[w["Company ID"]] : 'Genérico')) || 'Genérico';
      const model = w.Model || '';
      // Nombre limpio sin etiquetas
      const displayName = selectedBrand ? model : `${brand} ${model}`;
      
      // Si hay tokens de búsqueda, aplicar filtro
      if (queryTokens.length > 0) {
        const targetText = `${brand} ${model}`
          .toLowerCase()
          .replace(/[-/]/g, ' ');
          
        const matchesAll = queryTokens.every(token => {
          // Permitir coincidencia flexible para terminaciones comunes como "10a" -> "10" si no hay coincidencia exacta
          if (targetText.includes(token)) return true;
          
          // Si el token es algo como "10a" y no coincide, intentamos con "10" (número + letra al final)
          const numWithCharMatch = token.match(/^(\d+)[a-z]$/);
          if (numWithCharMatch && targetText.includes(numWithCharMatch[1])) {
            return true;
          }
          return false;
        });
        
        if (!matchesAll) continue;
      }
      
      results.push({
        driver: w,
        brand,
        displayName
      });
      
      // Límite de resultados: 100 si hay marca para hacer scroll, 30 si es búsqueda general
      if (results.length >= (selectedBrand ? 100 : 30)) break;
    }
    return results;
  }, [driversDb, searchQuery, selectedBrand, customDrivers]);

  // Resetear index activo cuando cambia la lista filtrada
  useEffect(() => {
    setActiveIndex(-1);
  }, [filteredDrivers]);

  // Hacer scroll automático al elemento activo
  useEffect(() => {
    if (activeIndex >= 0 && activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);


  const handleSelectDriver = (item: { driver: DatabaseWoofer; brand: string; displayName: string }) => {
    const mapped = mapDriverToSpeakerParams(item.driver);
    onPresetChange(item.driver.ID ? item.driver.ID.toString() : '', mapped);
    setSearchQuery(item.displayName);
    setShowDropdown(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown || filteredDrivers.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => {
        const nextIndex = prev + 1;
        return nextIndex < filteredDrivers.length ? nextIndex : 0;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => {
        const nextIndex = prev - 1;
        return nextIndex >= 0 ? nextIndex : filteredDrivers.length - 1;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && activeIndex < filteredDrivers.length) {
        handleSelectDriver(filteredDrivers[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
    }
  };

  // Sincronizar input si el preset cambia a vacío desde fuera (como al limpiar parámetros)
  useEffect(() => {
    if (!preset) {
      setSearchQuery('');
    }
  }, [preset]);

  // Derived calculations
  const [derived, setDerived] = useState<Awaited<ReturnType<typeof calcAutoParams>> | null>(null);
  const estimatedTS = React.useMemo(() => estimateMissingTS(params), [params]);

  useEffect(() => {
    const fetchDerived = async () => {
      const merged: SpeakerParams = {
        ...params,
        fs: params.fs || estimatedTS.fs || 0,
        vas: params.vas || estimatedTS.vas || 0,
        qts: params.qts || estimatedTS.qts || 0,
        qes: params.qes || estimatedTS.qes || 0,
        qms: params.qms || estimatedTS.qms || 0,
        sd: params.sd || estimatedTS.sd || 0,
        xmax: params.xmax || estimatedTS.xmax || 0,
      };
      if (merged.fs && merged.vas && merged.qts) {
        const results = await calcAutoParams(merged);
        setDerived(results);
      } else {
        setDerived(null);
      }
    };
    fetchDerived();
  }, [params, estimatedTS]);

  const hasAutoFillableParams = React.useMemo(() => {
    if (Object.keys(estimatedTS).length > 0) return true;
    if (!derived) return false;
    return (
      (!params.bl && derived.bl > 0) ||
      (!params.mms && derived.mms > 0) ||
      (!params.cms && derived.cms > 0) ||
      (!params.vd && derived.vd > 0)
    );
  }, [estimatedTS, derived, params.bl, params.mms, params.cms, params.vd]);

  const handleAutoFillMissing = () => {
    const nextParams = { ...params };
    if ((!nextParams.fs || nextParams.fs <= 0) && estimatedTS.fs) nextParams.fs = estimatedTS.fs;
    if ((!nextParams.vas || nextParams.vas <= 0) && estimatedTS.vas) nextParams.vas = estimatedTS.vas;
    if ((!nextParams.qts || nextParams.qts <= 0) && estimatedTS.qts) nextParams.qts = estimatedTS.qts;
    if ((!nextParams.qms || nextParams.qms <= 0) && estimatedTS.qms) nextParams.qms = estimatedTS.qms;
    if ((!nextParams.qes || nextParams.qes <= 0) && estimatedTS.qes) nextParams.qes = estimatedTS.qes;
    if ((!nextParams.sd || nextParams.sd <= 0) && estimatedTS.sd) nextParams.sd = estimatedTS.sd;
    if ((!nextParams.xmax || nextParams.xmax <= 0) && estimatedTS.xmax) nextParams.xmax = estimatedTS.xmax;
    if ((!nextParams.vd || nextParams.vd <= 0) && (estimatedTS.vd || (derived && derived.vd > 0))) {
      nextParams.vd = estimatedTS.vd || Math.round((derived?.vd || 0) * 10) / 10;
    }
    if ((!nextParams.bl || nextParams.bl <= 0) && derived && derived.bl > 0) {
      nextParams.bl = Math.round(derived.bl * 100) / 100;
    }
    if ((!nextParams.mms || nextParams.mms <= 0) && derived && derived.mms > 0) {
      nextParams.mms = Math.round(derived.mms * 10) / 10;
    }
    if ((!nextParams.cms || nextParams.cms <= 0) && derived && derived.cms > 0) {
      nextParams.cms = Math.round(derived.cms * 1000) / 1000;
    }
    onParamsChange(nextParams);
  };

  const numericFieldValue = (field: keyof SpeakerParams): number | '' => {
    const val = params[field];
    if (val === undefined || val === null || typeof val !== 'number' || !Number.isFinite(val)) return '';
    const unitType = UNIT_TYPES[field];
    if (unitType) {
      return convertTo(val, unitType, unitSystem);
    }
    return val;
  };

  const handleNumericFieldChange = (field: keyof SpeakerParams, val: number | undefined) => {
    const nextParams = { ...params };
    if (val === undefined || !Number.isFinite(val)) {
      delete nextParams[field];
    } else {
      const unitType = UNIT_TYPES[field];
      (nextParams[field] as number) = unitType ? convertFrom(val, unitType, unitSystem) : val;
    }

    if (field === 'qms' || field === 'qes') {
      const qms = field === 'qms' ? val : params.qms;
      const qes = field === 'qes' ? val : params.qes;
      if (qms && qes && qms > 0 && qes > 0) {
        nextParams.qts = Math.round((qms * qes) / (qms + qes) * 1000) / 1000;
      }
    }

    onParamsChange(nextParams);
  };

  const handleInputChange = (field: keyof SpeakerParams, val: string) => {
    const nextParams = { ...params };
    if (field === 'diaNominal') {
      nextParams.diaNominal = val;
    }
    onParamsChange(nextParams);
  };

  return (
    <aside className={`panel speaker-panel${isCollapsed ? ' is-collapsed' : ''}`} style={panelStyle}>
      {/* CAD Dock Header */}
      <div
        className={`cad-dock-header${onToggleCollapse ? ' collapsible' : ''}`}
        onClick={onToggleCollapse}
        role={onToggleCollapse ? 'button' : undefined}
        aria-expanded={!isCollapsed}
      >
        <div className="cad-dock-title">
          {onToggleCollapse && <span className="cad-dock-chevron">{isCollapsed ? '▸' : '▾'}</span>}
          <span className="cad-dock-icon">≡</span>
          <span>{t("TRANSDUCTOR THIELE-SMALL")}</span>
        </div>
        <div className="cad-dock-actions">
          <span className="cad-dock-tag">{preset ? t("PRESET") : t("PERSONALIZADO")}</span>
        </div>
      </div>

      <div className="panel-scroll-body">
      {/* Selector de Pestañas de Altavoz (Menú de Texto Plano) */}
      <div className="driver-menu-links" style={{ display: 'flex', gap: '1rem', marginBottom: '0.85rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '0.4rem' }}>
        <button 
          type="button"
          onClick={() => setDriverTab('view')}
          style={{ 
            background: 'none', 
            border: 'none', 
            padding: 0, 
            margin: 0, 
            color: driverTab === 'view' ? 'var(--text-main)' : 'var(--text-muted)', 
            fontWeight: driverTab === 'view' ? 'bold' : 'normal', 
            fontSize: '0.82rem',
            cursor: 'pointer',
            fontFamily: 'var(--font-sans)',
            outline: 'none',
            letterSpacing: 'normal',
            transition: 'color 0.15s ease'
          }}
        >
          {t("Driver")}
        </button>
        <button 
          type="button"
          onClick={() => setDriverTab('edit')}
          style={{ 
            background: 'none', 
            border: 'none',   
            padding: 0, 
            margin: 0, 
            color: driverTab === 'edit' ? 'var(--text-main)' : 'var(--text-muted)', 
            fontWeight: driverTab === 'edit' ? 'bold' : 'normal', 
            fontSize: '0.82rem',
            cursor: 'pointer',
            fontFamily: 'var(--font-sans)',
            outline: 'none',
            letterSpacing: 'normal',
            transition: 'color 0.15s ease'
          }}
        >
          {t("Agregar / Editar")}
        </button>
      </div>

      {/* PESTAÑA 1: CARGAR / SIMULACIÓN */}
      {driverTab === 'view' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: '0.5rem' }} ref={searchRef}>
          <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
            <label>{t("Marca / Fabricante:")}</label>
            <select
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                setSearchQuery(''); // Limpiar modelo al cambiar de marca
                onPresetChange('', null); // Limpiar parámetros cargados
                setShowDropdown(true); // Abrir el dropdown para sugerir modelos
              }}
              className="input-select"
              style={{ width: '100%', height: '34px' }}
              disabled={loadingDb}
            >
              <option value="">{t("Todas las marcas")}</option>
              {brandsList.map(brand => (
                <option key={brand} value={brand}>{brand}</option>
              ))}
            </select>
          </div>

          <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
            <label>{t("Modelo del Altavoz:")}</label>
            <div className="search-container">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowDropdown(true);
                }}
                onFocus={() => setShowDropdown(true)}
                onKeyDown={handleKeyDown}
                placeholder={
                  loadingDb 
                    ? t("Cargando base de datos (27 MB)...") 
                    : selectedBrand 
                      ? t("Selecciona modelo de " + selectedBrand + "...")
                      : t("Buscar modelo o escribe marca...")
                }
                disabled={loadingDb}
                className="input-text"
                style={{ width: '100%', height: '34px', paddingRight: '2rem' }}
              />
              {loadingDb && (
                <div className="search-loading">
                  {t("Cargando base de datos...")}
                </div>
              )}
              {showDropdown && filteredDrivers.length > 0 && (
                <ul className="search-dropdown">
                  {filteredDrivers.map((item, index) => (
                    <li
                      key={item.driver.ID}
                      onClick={() => handleSelectDriver(item)}
                      className={`search-item ${index === activeIndex ? 'active' : ''}`}
                      ref={index === activeIndex ? activeRef : null}
                    >
                      {item.displayName}
                    </li>
                  ))}
                </ul>
              )}
              {showDropdown && (searchQuery.trim() || selectedBrand) && filteredDrivers.length === 0 && !loadingDb && (
                <ul className="search-dropdown" style={{ maxHeight: 'none' }}>
                  <li className="search-item" style={{ cursor: 'default', color: 'var(--text-muted)' }}>
                    {t("No se encontraron resultados")}
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PESTAÑA 2: AGREGAR / EDITAR */}
      {driverTab === 'edit' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: '0.5rem', padding: '0.4rem', borderRadius: '4px', background: 'rgba(255,255,255,0.01)' }}>
          <div className="input-group input-group-full" style={{ marginBottom: 0 }} ref={brandSearchRef}>
            <label>{t("Marca / Fabricante:")}</label>
            <div className="search-container">
              <input 
                type="text"
                value={saveBrand}
                onChange={(e) => {
                  setSaveBrand(e.target.value);
                  setBrandActiveIndex(-1);
                  setShowBrandDropdown(true);
                }}
                onFocus={() => setShowBrandDropdown(true)}
                onKeyDown={(e) => {
                  if (!showBrandDropdown || filteredBrands.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setBrandActiveIndex(prev => (prev + 1 < filteredBrands.length ? prev + 1 : 0));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setBrandActiveIndex(prev => (prev - 1 >= 0 ? prev - 1 : filteredBrands.length - 1));
                  } else if (e.key === 'Enter' && brandActiveIndex >= 0 && brandActiveIndex < filteredBrands.length) {
                    e.preventDefault();
                    setSaveBrand(filteredBrands[brandActiveIndex]);
                    setShowBrandDropdown(false);
                  } else if (e.key === 'Escape') {
                    setShowBrandDropdown(false);
                  }
                }}
                placeholder={t("Ej. Pioneer, Eminence...")}
                className="input-text"
                style={{ width: '100%', height: '34px' }}
              />
              {showBrandDropdown && filteredBrands.length > 0 && (
                <ul className="search-dropdown">
                  {filteredBrands.map((brand, index) => (
                    <li
                      key={brand}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSaveBrand(brand);
                        setShowBrandDropdown(false);
                      }}
                      className={`search-item ${index === brandActiveIndex ? 'active' : ''}`}
                    >
                      {brand}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
            <label>{t("Modelo del Altavoz:")}</label>
            <input 
              type="text"
              value={saveModel}
              onChange={(e) => setSaveModel(e.target.value)}
              placeholder={t("Ej. TS-W311, Alpha-10...")}
              className="input-text"
              style={{ width: '100%', height: '34px' }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
            {currentCustomDriver ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 650, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  {t("Modificando altavoz guardado")}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button 
                    type="button" 
                    className="btn btn-primary" 
                    onClick={handleUpdateCustomDriver}
                    style={{ flex: 1, fontSize: '0.8rem', padding: '0.45rem 0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    {t("Guardar Cambios")}
                  </button>
                  <button 
                    type="button" 
                    className="btn" 
                    onClick={handleDeleteCustomDriver}
                    style={{ fontSize: '0.8rem', padding: '0.45rem 0.6rem', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.2)' }}
                  >
                    {t("Eliminar")}
                  </button>
                </div>
                <button 
                  type="button" 
                  className="btn" 
                  onClick={() => {
                    // Desvincular de este preset para poder guardarlo como uno nuevo
                    onPresetChange('', null);
                    // Cambiar el nombre a un modelo diferente o mantenerlo para guardarlo como una nueva copia
                    setSaveModel(saveModel + " Copia");
                    alert(t("Desvinculado del altavoz original. Ahora puedes cambiar el nombre y hacer click en 'Guardar como Nuevo'."));
                  }}
                  style={{ fontSize: '0.75rem', padding: '0.4rem 0.6rem', width: '100%', background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)' }}
                >
                  {t("Duplicar / Guardar como Nuevo")}
                </button>
              </div>
            ) : (
              <button 
                type="button" 
                className="btn btn-primary" 
                onClick={handleSaveCustomDriver}
                style={{ fontSize: '0.8rem', padding: '0.5rem 0.6rem', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                {t("Guardar como Altavoz Personalizado")}
              </button>
            )}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '0.25rem' }}>
        <h2 className="panel-title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0, fontSize: '12px', fontWeight: 700 }}>{t("Parámetros")}</h2>
      </div>

      <div className="form-section">
        {/* BLOQUE 1: ESPECIFICACIONES DEL ALTAVOZ */}
        <div className="form-subsection-title">{t("Especificaciones del Altavoz")}</div>
        <div className="input-group input-group-full">
          <label>{t("Configuración de Altavoces")}</label>
          <select 
            value={driverConfig} 
            onChange={(e) => onDriverConfigChange(e.target.value)} 
            className="input-select"
            style={{ width: '100%', height: '34px' }}
          >
            <option value="single">{t("Un Altavoz (Estándar)")}</option>
            <option value="parallel_2">{t("2 Altavoces en Paralelo (2x Vb)")}</option>
            <option value="series_2">{t("2 Altavoces en Serie (2x Vb)")}</option>
            <option value="dual_isolated">{t("2 Woofers con Cámaras Aisladas (2x Vb)")}</option>
            <option value="isobaric">{t("Isobárica / Push-Pull (0.5x Vb)")}</option>
          </select>
        </div>

        <div className="input-group input-group-full" style={{ marginTop: '0.4rem', marginBottom: '0.4rem' }}>
          <label>{t("Vías del Sistema")}</label>
          <div className="segmented-control" style={{ padding: '2px', borderRadius: '0px' }}>
            <button
              type="button"
              className={crossoverWays === 1 ? 'active' : ''}
              onClick={() => setCrossoverWays(1)}
              title={t("Solo Subwoofer / 1 Vía (Sin Tweeter)")}
              style={{ padding: '0.45rem 0.25rem', fontSize: '0.78rem', borderRadius: '0px', flex: 1 }}
            >
              {t("Subwoofer")}
            </button>
            <button
              type="button"
              className={crossoverWays === 2 ? 'active' : ''}
              onClick={() => setCrossoverWays(2)}
              style={{ padding: '0.45rem 0.25rem', fontSize: '0.78rem', borderRadius: '0px', flex: 1 }}
            >
              {t("2 Vías")}
            </button>
            <button
              type="button"
              className={crossoverWays === 3 ? 'active' : ''}
              onClick={() => setCrossoverWays(3)}
              style={{ padding: '0.45rem 0.25rem', fontSize: '0.78rem', borderRadius: '0px', flex: 1 }}
            >
              {t("3 Vías")}
            </button>
          </div>
        </div>

        {driverConfig !== 'single' && (
          <div className="alert-box info" style={{ padding: '0.6rem 0.8rem', fontSize: '0.8rem', marginBottom: '1rem', borderLeftColor: 'var(--primary)' }}>
            <span>
              <strong>{t("Configuración Equivalente:")}</strong>
              <ul style={{ margin: '0.3rem 0 0 1rem', padding: 0 }}>
                <li>{t("Volumen equivalente (Vas_eq):")} <strong>{driverConfig === 'isobaric' ? (params.vas ? (params.vas / 2).toFixed(1) : 0) : (params.vas ? (params.vas * 2).toFixed(1) : 0)} L</strong></li>
                <li>{t("Impedancia nominal equivalente:")} <strong>{driverConfig === 'parallel_2' || driverConfig === 'dual_isolated' ? (params.zNominal ? (params.zNominal / 2).toFixed(1) : 4) : driverConfig === 'series_2' ? (params.zNominal ? (params.zNominal * 2).toFixed(1) : 16) : (params.zNominal ?? 8)} Ω</strong></li>
                <li>{t("Frecuencia de resonancia propia:")} <strong>{params.fs ?? 0} Hz</strong></li>
                <li>{t("Sensibilidad resultante:")} <strong>{driverConfig === 'parallel_2' || driverConfig === 'dual_isolated' ? (params.sens ? (params.sens + 3).toFixed(1) : 92) : driverConfig === 'isobaric' ? (params.sens ? (params.sens - 3).toFixed(1) : 86) : (params.sens ?? 89)} dB (1W/1m)</strong></li>
              </ul>
            </span>
          </div>
        )}

        <div className="input-grid">
          <div className="input-group">
            <label>{t("Diámetro Nominal")}</label>
            <div className="input-wrapper">
              <input 
                type="text" 
                value={params.diaNominal || ''} 
                onChange={(e) => handleInputChange('diaNominal', e.target.value)}
                placeholder='e.g. 10" o 254mm' 
              />
            </div>
          </div>
          <div className="input-group">
            <label>{t("Impedancia Nominal")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.zNominal ?? ''}
                onValueChange={(v) => handleNumericFieldChange('zNominal', v)}
                placeholder="8"
                step="any"
              />
              <span className="unit-badge">Ω</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Potencia RMS (Watts)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.pe ?? ''}
                onValueChange={(v) => handleNumericFieldChange('pe', v)}
                placeholder="150"
                step="any"
              />
              <span className="unit-badge">W</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Program Power")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.pProg ?? ''}
                onValueChange={(v) => handleNumericFieldChange('pProg', v)}
                placeholder="300"
                step="any"
              />
              <span className="unit-badge">W</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Rango Frec. (Mín)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.freqMin ?? ''}
                onValueChange={(v) => handleNumericFieldChange('freqMin', v)}
                placeholder="57"
                step="any"
              />
              <span className="unit-badge">Hz</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Rango Frec. (Máx)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.freqMax ?? ''}
                onValueChange={(v) => handleNumericFieldChange('freqMax', v)}
                placeholder="4500"
                step="any"
              />
              <span className="unit-badge">Hz</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Sensibilidad (1W/1m)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.sens ?? ''}
                onValueChange={(v) => handleNumericFieldChange('sens', v)}
                placeholder="95.6"
                step="any"
              />
              <span className="unit-badge">dB</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Peso del Imán")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.magWeight ?? ''}
                onValueChange={(v) => handleNumericFieldChange('magWeight', v)}
                placeholder="20"
                step="any"
              />
              <span className="unit-badge">oz</span>
            </div>
          </div>
          <div className="input-group">
            <label style={{ whiteSpace: 'nowrap' }}>{t("Altura del Gap")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.gapHeight ?? ''}
                onValueChange={(v) => handleNumericFieldChange('gapHeight', v)}
                placeholder="6.4"
                step="any"
              />
              <span className="unit-badge">mm</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Diám. Bobina Móvil")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('vcDiameter')}
                onValueChange={(v) => handleNumericFieldChange('vcDiameter', v)}
                placeholder="38"
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('length_small', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Vol. Desplazado (Driver)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('driverVolDisplaced')}
                onValueChange={(v) => handleNumericFieldChange('driverVolDisplaced', v)}
                placeholder="0.95"
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('volume', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Diámetro Total Ext.")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('overallDiameter')}
                onValueChange={(v) => handleNumericFieldChange('overallDiameter', v)}
                placeholder="256.8"
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('length_small', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Corte en Bafle (Ø)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('baffleCutout')}
                onValueChange={(v) => handleNumericFieldChange('baffleCutout', v)}
                placeholder="231.9"
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('length_small', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>{t("Profundidad (Depth)")}</label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('driverDepth')}
                onValueChange={(v) => handleNumericFieldChange('driverDepth', v)}
                placeholder="99.1"
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('length_small', unitSystem)}</span>
            </div>
          </div>
        </div>

        {/* BLOQUE 2: PARÁMETROS THIELE & SMALL */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.2rem', marginTop: '0.3rem', borderBottom: '1px solid rgba(255, 255, 255, 0.04)', paddingBottom: '0.35rem', marginBottom: '0.45rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '0.4rem' }}>
            <div className="form-subsection-title" style={{ margin: 0, borderBottom: 'none', paddingBottom: 0 }}>{t("Parámetros Thiele & Small")}</div>
            {hasAutoFillableParams && (
              <button
                type="button"
                className="cad-quad-tile-btn"
                onClick={handleAutoFillMissing}
                title={t("Calcular y rellenar automáticamente los parámetros Thiele-Small faltantes a partir de los ya ingresados")}
              >
                {t("Auto-completar")}
              </button>
            )}
          </div>
          <label className="checkbox-container" style={{ fontWeight: 500, marginBottom: 0, cursor: 'pointer' }}>
            <input type="checkbox" checked={proMode} onChange={(e) => setProMode(e.target.checked)} />
            <div className="custom-checkbox" style={{ width: '13px', height: '13px' }}></div>
            <span style={{ fontSize: '0.72rem', color: 'var(--primary)', fontWeight: 600 }}>{t("Parámetros Avanzados")}</span>
          </label>
        </div>

        <div className="input-grid">
          <div className="input-group">
            <label title={t("Frecuencia de resonancia al aire libre (equivalente a Resonance)")}>Fs <span className="label-desc">({t("Resonancia")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={params.fs ?? ''}
                onValueChange={(v) => handleNumericFieldChange('fs', v)}
                placeholder={estimatedTS.fs ? `${estimatedTS.fs} (auto)` : "45"}
                step="0.1"
                required
              />
              <span className="unit-badge">Hz</span>
            </div>
          </div>
          <div className="input-group">
            <label>Vas <span className="label-desc">({t("Vol. Eq")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('vas')}
                onValueChange={(v) => handleNumericFieldChange('vas', v)}
                placeholder={estimatedTS.vas ? `${convertTo(estimatedTS.vas, 'volume', unitSystem).toFixed(1)} (auto)` : convertTo(60, 'volume', unitSystem).toFixed(1)}
                step="any"
                required
              />
              <span className="unit-badge">{getUnitLabel('volume', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>Qms <span className="label-desc">({t("Q Mecánico")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={params.qms ?? ''}
                onValueChange={(v) => handleNumericFieldChange('qms', v)}
                placeholder={estimatedTS.qms ? `${estimatedTS.qms} (auto)` : "4.5"}
                step="any"
              />
            </div>
          </div>
          <div className="input-group">
            <label>Qes <span className="label-desc">({t("Q Eléctrico")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={params.qes ?? ''}
                onValueChange={(v) => handleNumericFieldChange('qes', v)}
                placeholder={estimatedTS.qes ? `${estimatedTS.qes} (auto)` : "0.45"}
                step="any"
              />
            </div>
          </div>
          <div className="input-group">
            <label>Qts <span className="label-desc">({t("Q Total")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={params.qts ?? ''}
                onValueChange={(v) => handleNumericFieldChange('qts', v)}
                placeholder={estimatedTS.qts ? `${estimatedTS.qts} (auto)` : "0.41"}
                step="any"
              />
            </div>
          </div>
          <div className="input-group">
            <label>Sd <span className="label-desc">({t("Área Cono")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={2}
                value={numericFieldValue('sd')}
                onValueChange={(v) => handleNumericFieldChange('sd', v)}
                placeholder={estimatedTS.sd ? `${convertTo(estimatedTS.sd, 'area', unitSystem).toFixed(1)} (auto)` : convertTo(350, 'area', unitSystem).toFixed(1)}
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('area', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>Xmax <span className="label-desc">({t("Excursión")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={numericFieldValue('xmax')}
                onValueChange={(v) => handleNumericFieldChange('xmax', v)}
                placeholder={estimatedTS.xmax ? `${convertTo(estimatedTS.xmax, 'length_small', unitSystem).toFixed(2)} (auto)` : convertTo(6.5, 'length_small', unitSystem).toFixed(2)}
                step="any"
              />
              <span className="unit-badge">{getUnitLabel('length_small', unitSystem)}</span>
            </div>
          </div>
          <div className="input-group">
            <label>Re <span className="label-desc">({t("Resist. DC")})</span></label>
            <div className="input-wrapper">
              <NumericInput
                allowEmpty={true}
                treatZeroAsEmpty={true}
                decimals={3}
                value={params.re ?? ''}
                onValueChange={(v) => handleNumericFieldChange('re', v)}
                placeholder="3.6"
                step="any"
              />
              <span className="unit-badge">Ω</span>
            </div>
          </div>
        </div>

        {/* TS Avanzados (Se despliegan en el mismo bloque al activar pro) */}
        {proMode && (
          <div className="input-grid" style={{ marginTop: '0.75rem' }}>
            <div className="input-group">
              <label>BL <span className="label-desc">({t("Fuerza Motor")})</span></label>
              <div className="input-wrapper">
                <NumericInput
                  allowEmpty={true}
                  treatZeroAsEmpty={true}
                  decimals={3}
                  value={params.bl ?? ''}
                  onValueChange={(v) => handleNumericFieldChange('bl', v)}
                  placeholder={derived?.bl.toFixed(2) || "7.5"}
                  step="any"
                />
                <span className="unit-badge">T-m</span>
              </div>
            </div>
            <div className="input-group">
              <label>Mms <span className="label-desc">({t("Masa Móvil")})</span></label>
              <div className="input-wrapper">
                <NumericInput
                  allowEmpty={true}
                  treatZeroAsEmpty={true}
                  decimals={3}
                  value={params.mms ?? ''}
                  onValueChange={(v) => handleNumericFieldChange('mms', v)}
                  placeholder={derived?.mms.toFixed(1) || "22"}
                  step="any"
                />
                <span className="unit-badge">g</span>
              </div>
            </div>
            <div className="input-group">
              <label>Cms <span className="label-desc">({t("Compliancia")})</span></label>
              <div className="input-wrapper">
                <NumericInput
                  allowEmpty={true}
                  treatZeroAsEmpty={true}
                  decimals={4}
                  value={params.cms ?? ''}
                  onValueChange={(v) => handleNumericFieldChange('cms', v)}
                  placeholder={derived?.cms.toFixed(3) || "0.46"}
                  step="any"
                />
                <span className="unit-badge">mm/N</span>
              </div>
            </div>
            <div className="input-group">
              <label>Xlim <span className="label-desc">({t("Límite Mecánico")})</span></label>
              <div className="input-wrapper">
                <NumericInput
                  allowEmpty={true}
                  treatZeroAsEmpty={true}
                  decimals={3}
                  value={numericFieldValue('xlim')}
                  onValueChange={(v) => handleNumericFieldChange('xlim', v)}
                  placeholder={convertTo(9.1, 'length_small', unitSystem).toFixed(2)}
                  step="any"
                />
                <span className="unit-badge">{getUnitLabel('length_small', unitSystem)}</span>
              </div>
            </div>
            <div className="input-group">
              <label>Le <span className="label-desc">({t("Inductancia")})</span></label>
              <div className="input-wrapper">
                <NumericInput
                  allowEmpty={true}
                  treatZeroAsEmpty={true}
                  decimals={3}
                  value={params.le ?? ''}
                  onValueChange={(v) => handleNumericFieldChange('le', v)}
                  placeholder="0.8"
                  step="any"
                />
                <span className="unit-badge">mH</span>
              </div>
            </div>
            <div className="input-group">
              <label>Vd <span className="label-desc">({t("Vol. Desplazado")})</span></label>
              <div className="input-wrapper">
                <NumericInput
                  allowEmpty={true}
                  treatZeroAsEmpty={true}
                  decimals={2}
                  value={numericFieldValue('vd')}
                  onValueChange={(v) => handleNumericFieldChange('vd', v)}
                  placeholder={derived ? convertTo(derived.vd, 'volume_small', unitSystem).toFixed(1) : convertTo(114, 'volume_small', unitSystem).toFixed(1)}
                  step="any"
                />
                <span className="unit-badge">{getUnitLabel('volume_small', unitSystem)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Parámetros Derivados Pro */}
      {proMode && derived && (
        <div className="pro-calc-panel">
          <span className="pro-calc-title">{t("Parámetros Derivados (Pro)")}</span>
          <div className="pro-calc-row">
            <span className="pro-calc-label">{t("Eficiencia de Ref. (η₀):")}</span>
            <span className="pro-calc-value">{derived.eta0 > 0 ? `${(derived.eta0 * 100).toFixed(3)} %` : '-- %'}</span>
          </div>
          <div className="pro-calc-row">
            <span className="pro-calc-label">{t("Sensibilidad Ref. (1W/1m):")}</span>
            <span className="pro-calc-value">{(derived.spl ?? 0) > 0 ? `${derived.spl?.toFixed(1)} dB${params.sens ? ' (' + t("Manual") + ')' : ' (' + t("Sugerida") + ')'}` : '-- dB'}</span>
          </div>
          <div className="pro-calc-row">
            <span className="pro-calc-label">{t("SPL Máximo (RMS a Pe):")}</span>
            <span className="pro-calc-value">{derived.splMax > 0 ? `${derived.splMax.toFixed(1)} dB` : '-- dB'}</span>
          </div>
          <div className="pro-calc-row">
            <span className="pro-calc-label">{t("Pérdidas Susp. (Rms):")}</span>
            <span className="pro-calc-value">{derived.rms > 0 ? `${derived.rms.toFixed(2)} kg/s` : '-- kg/s'}</span>
          </div>
          <div className="pro-calc-row">
            <span className="pro-calc-label">{t("Impedancia Resonancia (Zmax):")}</span>
            <span className="pro-calc-value">{derived.zmax > 0 ? `${derived.zmax.toFixed(1)} Ω` : '-- Ω'}</span>
          </div>
          <div className="pro-calc-row">
            <span className="pro-calc-label">{t("EBP (Fs / Qes):")}</span>
            <span className="pro-calc-value">
              {(params.fs || estimatedTS.fs) && (params.qes || estimatedTS.qes)
                ? Math.round((params.fs || estimatedTS.fs || 0) / (params.qes || estimatedTS.qes || 1))
                : '--'}
            </span>
          </div>
          {(derived.autoCms || derived.autoMms || derived.autoBl || derived.autoVd) && (
            <div className="pro-calc-row" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {t("* Compliancia y Masa auto-calculadas.")}
            </div>
          )}
        </div>
      )}

      {/* Secciones colapsables de Medio (3 vías) y Driver/Tweeter (2 y 3 vías) después del driver principal */}
      {crossoverWays === 3 && (
        <div style={{ marginTop: '0.65rem', marginBottom: '0.55rem', padding: midExpanded ? '0.75rem' : '0.5rem 0.75rem', background: 'rgba(234,179,8,0.03)', border: '1px solid rgba(234,179,8,0.18)', borderRadius: '8px' }}>
          <div
            role="button"
            tabIndex={0}
            aria-expanded={midExpanded}
            onClick={() => setMidExpanded(prev => !prev)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMidExpanded(prev => !prev); } }}
            className="form-subsection-title"
            style={{ marginTop: 0, marginBottom: midExpanded ? '0.55rem' : 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', userSelect: 'none' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span className="cad-dock-chevron">{midExpanded ? '▾' : '▸'}</span>
              <span>{t("Parámetros de Medios (Midrange T/S)")}</span>
            </span>
            {!midExpanded && (
              <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                {midFs}Hz · {zMidrange}Ω · {midSens}dB
              </span>
            )}
          </div>

          {midExpanded && (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.5rem' }}>
                <div className="segmented-control" style={{ padding: '2px', borderRadius: '0px' }}>
                  <button
                    type="button"
                    className={midSelectorTab === 'list' ? 'active' : ''}
                    onClick={() => setMidSelectorTab('list')}
                    style={{ padding: '0.18rem 0.45rem', fontSize: '0.67rem', borderRadius: '0px' }}
                  >
                    {t("Lista")}
                  </button>
                  <button
                    type="button"
                    className={midSelectorTab === 'manual' ? 'active' : ''}
                    onClick={() => setMidSelectorTab('manual')}
                    style={{ padding: '0.18rem 0.45rem', fontSize: '0.67rem', borderRadius: '0px' }}
                  >
                    {t("Manual / Guardar")}
                  </button>
                </div>
              </div>

              {midSelectorTab === 'list' ? (
                <div ref={midSearchRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.6rem' }}>
                  <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
                    <label>{t("Marca (Medio):")}</label>
                    <select
                      value={midSelectedBrand}
                      onChange={(e) => {
                        setMidSelectedBrand(e.target.value);
                        setMidSearchQuery('');
                        setShowMidDropdown(true);
                      }}
                      className="input-select"
                      style={{ width: '100%', height: '32px' }}
                      disabled={loadingDb}
                    >
                      <option value="">{loadingDb ? t("Cargando...") : t("-- Todas las Marcas --")}</option>
                      {midBrandsList.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                  <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
                    <label>{t("Modelo de Medio:")}</label>
                    <div className="search-container">
                      <input
                        type="text"
                        value={midSearchQuery}
                        onChange={(e) => {
                          setMidSearchQuery(e.target.value);
                          setShowMidDropdown(true);
                        }}
                        onFocus={() => setShowMidDropdown(true)}
                        placeholder={midSelectedBrand ? `${t("Buscar modelo de")} ${midSelectedBrand}...` : t("Buscar modelo o selecciona marca...")}
                        className="input-text"
                        style={{ width: '100%', height: '32px' }}
                        disabled={loadingDb}
                      />
                      {showMidDropdown && filteredMidranges.length > 0 && (
                        <ul className="search-dropdown">
                          {filteredMidranges.map(item => (
                            <li
                              key={item.id}
                              onClick={() => {
                                setMidFs(item.fs);
                                setMidVas(item.vas);
                                setMidQts(item.qts);
                                if (item.targetQtc) setMidTargetQtc(item.targetQtc);
                                setZMidrange(item.z);
                                setMidRe(item.re);
                                setMidLe(item.le);
                                setMidSens(item.sens);
                                setMidPe(item.pe);
                                setMidSearchQuery(item.displayName);
                                setShowMidDropdown(false);
                              }}
                              className="search-item"
                              style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}
                            >
                              <span>{item.displayName}</span>
                              <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                {item.fs.toFixed(0)}Hz · {item.z}Ω
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {showMidDropdown && (midSearchQuery.trim() || midSelectedBrand) && filteredMidranges.length === 0 && !loadingDb && (
                        <ul className="search-dropdown" style={{ maxHeight: 'none' }}>
                          <li className="search-item" style={{ cursor: 'default', color: 'var(--text-muted)' }}>
                            {t("No se encontraron resultados")}
                          </li>
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.6rem', padding: '0.45rem', background: 'rgba(255,255,255,0.02)', borderRadius: '6px' }}>
                  <div className="input-grid">
                    <div className="input-group">
                      <label>{t("Marca:")}</label>
                      <input
                        type="text"
                        value={midSaveBrand}
                        onChange={(e) => setMidSaveBrand(e.target.value)}
                        placeholder="Ej. Eminence, Beyma..."
                        className="input-text"
                        style={{ width: '100%', height: '30px' }}
                      />
                    </div>
                    <div className="input-group">
                      <label>{t("Modelo:")}</label>
                      <input
                        type="text"
                        value={midSaveModel}
                        onChange={(e) => setMidSaveModel(e.target.value)}
                        placeholder="Ej. Alpha-6A, 6MI90..."
                        className="input-text"
                        style={{ width: '100%', height: '30px' }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSaveCustomMidrange}
                    style={{ fontSize: '0.74rem', padding: '0.35rem 0.6rem' }}
                  >
                    {t("Guardar Medio en Lista")}
                  </button>
                </div>
              )}

              <div className="input-grid">
                <div className="input-group">
                  <label>Fs (Hz)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={1}
                      min={20}
                      value={midFs}
                      onValueChange={(v) => { if (v !== undefined) setMidFs(v); }}
                      step={1}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Vas ({getUnitLabel('volume', unitSystem)})</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={3}
                      min={0.01}
                      value={convertTo(midVas, 'volume', unitSystem)}
                      onValueChange={(v) => {
                        if (v !== undefined) setMidVas(convertFrom(v, 'volume', unitSystem));
                      }}
                      step={0.1}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Qts</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={3}
                      min={0.05}
                      value={midQts}
                      onValueChange={(v) => { if (v !== undefined) setMidQts(v); }}
                      step={0.01}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Qtc Obj.</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={3}
                      min={0.2}
                      value={midTargetQtc}
                      onValueChange={(v) => { if (v !== undefined) setMidTargetQtc(v); }}
                      step={0.01}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Z (Ω)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={1}
                      min={2}
                      max={32}
                      value={zMidrange}
                      onValueChange={(v) => { if (v !== undefined) setZMidrange(v); }}
                      step={1}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Re (Ω)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={2}
                      min={0.5}
                      max={32}
                      value={midRe}
                      onValueChange={(v) => { if (v !== undefined) setMidRe(v); }}
                      step={0.1}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Le (mH)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={3}
                      min={0.01}
                      max={10}
                      value={midLe}
                      onValueChange={(v) => { if (v !== undefined) setMidLe(v); }}
                      step={0.05}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>{t("Sens.")} (dB)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={1}
                      min={70}
                      max={120}
                      value={midSens}
                      onValueChange={(v) => { if (v !== undefined) setMidSens(v); }}
                      step={0.5}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Pe (W)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={0}
                      min={5}
                      max={2000}
                      value={midPe}
                      onValueChange={(v) => { if (v !== undefined) setMidPe(v); }}
                      step={5}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {crossoverWays >= 2 && (
        <div style={{ marginTop: '0.5rem', marginBottom: '0.65rem', padding: twExpanded ? '0.75rem' : '0.5rem 0.75rem', background: 'rgba(236,72,153,0.03)', border: '1px solid rgba(236,72,153,0.18)', borderRadius: '8px' }}>
          <div
            role="button"
            tabIndex={0}
            aria-expanded={twExpanded}
            onClick={() => setTwExpanded(prev => !prev)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setTwExpanded(prev => !prev); } }}
            className="form-subsection-title"
            style={{ marginTop: 0, marginBottom: twExpanded ? '0.55rem' : 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', userSelect: 'none' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span className="cad-dock-chevron">{twExpanded ? '▾' : '▸'}</span>
              <span>{t("Parámetros de Driver / Tweeter (T/S)")}</span>
            </span>
            {!twExpanded && (
              <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                {tweeterFs}Hz · {zTweeter}Ω · {tweeterSens}dB
              </span>
            )}
          </div>

          {twExpanded && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  {t("Corte mín.")} ≥ <strong>{Math.round((tweeterFs || 0) * 2)} Hz</strong> (2×Fs)
                </div>
                <div className="segmented-control" style={{ padding: '2px', borderRadius: '0px' }}>
                  <button
                    type="button"
                    className={twSelectorTab === 'list' ? 'active' : ''}
                    onClick={() => setTwSelectorTab('list')}
                    style={{ padding: '0.18rem 0.45rem', fontSize: '0.67rem', borderRadius: '0px' }}
                  >
                    {t("Lista")}
                  </button>
                  <button
                    type="button"
                    className={twSelectorTab === 'manual' ? 'active' : ''}
                    onClick={() => setTwSelectorTab('manual')}
                    style={{ padding: '0.18rem 0.45rem', fontSize: '0.67rem', borderRadius: '0px' }}
                  >
                    {t("Manual / Guardar")}
                  </button>
                </div>
              </div>

              {twSelectorTab === 'list' ? (
                <div ref={twSearchRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.6rem' }}>
                  <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
                    <label>{t("Marca (Driver / Tweeter):")}</label>
                    <select
                      value={twSelectedBrand}
                      onChange={(e) => {
                        setTwSelectedBrand(e.target.value);
                        setTwSearchQuery('');
                        setShowTwDropdown(true);
                      }}
                      className="input-select"
                      style={{ width: '100%', height: '32px' }}
                      disabled={loadingDb}
                    >
                      <option value="">{loadingDb ? t("Cargando...") : t("-- Todas las Marcas --")}</option>
                      {twBrandsList.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                  <div className="input-group input-group-full" style={{ marginBottom: 0 }}>
                    <label>{t("Modelo de Driver / Tweeter:")}</label>
                    <div className="search-container">
                      <input
                        type="text"
                        value={twSearchQuery}
                        onChange={(e) => {
                          setTwSearchQuery(e.target.value);
                          setShowTwDropdown(true);
                        }}
                        onFocus={() => setShowTwDropdown(true)}
                        placeholder={twSelectedBrand ? `${t("Buscar modelo de")} ${twSelectedBrand}...` : t("Buscar modelo o selecciona marca...")}
                        className="input-text"
                        style={{ width: '100%', height: '32px' }}
                        disabled={loadingDb}
                      />
                      {showTwDropdown && filteredTweeters.length > 0 && (
                        <ul className="search-dropdown">
                          {filteredTweeters.map(item => (
                            <li
                              key={item.id}
                              onClick={() => {
                                setTweeterFs(item.fs);
                                setZTweeter(item.z);
                                setTweeterRe(item.re);
                                setTweeterLe(item.le);
                                setTweeterSens(item.sens);
                                setTweeterPe(item.pe);
                                setTwSearchQuery(item.displayName);
                                setShowTwDropdown(false);
                              }}
                              className="search-item"
                              style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}
                            >
                              <span>{item.displayName}</span>
                              <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                {item.fs.toFixed(0)}Hz · {item.sens.toFixed(0)}dB
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {showTwDropdown && (twSearchQuery.trim() || twSelectedBrand) && filteredTweeters.length === 0 && !loadingDb && (
                        <ul className="search-dropdown" style={{ maxHeight: 'none' }}>
                          <li className="search-item" style={{ cursor: 'default', color: 'var(--text-muted)' }}>
                            {t("No se encontraron resultados")}
                          </li>
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.6rem', padding: '0.45rem', background: 'rgba(255,255,255,0.02)', borderRadius: '6px' }}>
                  <div className="input-grid">
                    <div className="input-group">
                      <label>{t("Marca:")}</label>
                      <input
                        type="text"
                        value={twSaveBrand}
                        onChange={(e) => setTwSaveBrand(e.target.value)}
                        placeholder="Ej. Peerless, Selenium, Dayton..."
                        className="input-text"
                        style={{ width: '100%', height: '30px' }}
                      />
                    </div>
                    <div className="input-group">
                      <label>{t("Modelo:")}</label>
                      <input
                        type="text"
                        value={twSaveModel}
                        onChange={(e) => setTwSaveModel(e.target.value)}
                        placeholder="Ej. D250-X, ST200, DC28F..."
                        className="input-text"
                        style={{ width: '100%', height: '30px' }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSaveCustomTweeter}
                    style={{ fontSize: '0.74rem', padding: '0.35rem 0.6rem' }}
                  >
                    {t("Guardar Driver/Tweeter en Lista")}
                  </button>
                </div>
              )}

              <div className="input-grid">
                <div className="input-group">
                  <label>Fs (Hz)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={0}
                      min={200}
                      max={8000}
                      value={tweeterFs}
                      onValueChange={(v) => { if (v !== undefined) setTweeterFs(v); }}
                      step={50}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Z (Ω)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={1}
                      min={2}
                      max={32}
                      value={zTweeter}
                      onValueChange={(v) => { if (v !== undefined) setZTweeter(v); }}
                      step={1}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Re (Ω)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={2}
                      min={0.5}
                      max={32}
                      value={tweeterRe}
                      onValueChange={(v) => { if (v !== undefined) setTweeterRe(v); }}
                      step={0.1}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Le (mH)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={3}
                      min={0.005}
                      max={5}
                      value={tweeterLe}
                      onValueChange={(v) => { if (v !== undefined) setTweeterLe(v); }}
                      step={0.01}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>{t("Sens.")} (dB)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={1}
                      min={75}
                      max={125}
                      value={tweeterSens}
                      onValueChange={(v) => { if (v !== undefined) setTweeterSens(v); }}
                      step={0.5}
                    />
                  </div>
                </div>
                <div className="input-group">
                  <label>Pe (W)</label>
                  <div className="input-wrapper">
                    <NumericInput
                      decimals={0}
                      min={5}
                      max={500}
                      value={tweeterPe}
                      onValueChange={(v) => { if (v !== undefined) setTweeterPe(v); }}
                      step={5}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Notificaciones en vivo */}
      {validationError && (
        <div className="notification-area active error">
          <span>{validationError}</span>
        </div>
      )}
      </div>
    </aside>
  );
};
