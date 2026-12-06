import { useState, useEffect, useRef, useCallback, useDeferredValue, useMemo } from 'react';
import { Header } from './components/Header';
import { SpeakerParamsForm } from './components/SpeakerParamsForm';
import { BoxParamsForm } from './components/BoxParamsForm';
import { SimulationChart } from './components/SimulationChart';
import { CabinetTab } from './components/CabinetTab';
import { CrossoverTab } from './components/CrossoverTab';
import { type Lang, translate } from './utils/translations';
import { type UnitSystem, convertTo, getUnitLabel, nextUnitSystem } from './utils/units';
import type { SpeakerParams, CalculatedSealed, CalculatedPorted, CalculatedBandpass, CustomDriver, WoodCabinetData, CrossoverExportData, WoodShape, VentedAlignmentType, Bandpass6Topology, MidrangeParams, TweeterParams } from './types';
import { estimateF3, calcPortLength, getKCorrection, calcOptimalPortForSpeaker, calcVentAirVelocity } from './utils/acousticMath';
import { getWasm, getWasmSafe, calcVolumenNetoMadera, calcSuggestFbByAlignment, dampingTypeToLevel } from './wasm/index.ts';
import { generateReportHTML, printReportHtml } from './utils/reportGenerator';
import { StatusBar } from './components/StatusBar';
import { DriverDatabaseModal } from './components/DriverDatabaseModal';

interface AppProps {
  wasmError?: string | null;
}

function App({ wasmError }: AppProps) {
  // Language & Units
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') as Lang) || 'es');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => (localStorage.getItem('unitSystem') as UnitSystem) || 'metric');
  const [activeTab, setActiveTab] = useState<'wood' | 'port' | 'damping' | 'crossover'>('wood');
  const [workspaceView, setWorkspaceView] = useState<'split' | 'simulation' | 'cabinet' | 'crossover'>('split');
  const [boxType, setBoxType] = useState<'sealed' | 'ported' | 'bandpass'>('sealed');
  const [ventedAlignment, setVentedAlignment] = useState<VentedAlignmentType>('B4');
  const [externalSubwoofer, setExternalSubwoofer] = useState<boolean>(false);
  const t = useCallback((text: string) => translate(text, lang), [lang]);

  const handleBoxTypeChange = (newType: 'sealed' | 'ported' | 'bandpass') => {
    setBoxType(newType);
    if (newType === 'sealed' && activeTab === 'port') {
      setActiveTab('wood');
    }
  };

  // Crossover State
  const [crossoverWays, setCrossoverWays] = useState<number>(2);
  const handleCrossoverWaysChange = (ways: number) => {
    setCrossoverWays(ways);
    if (ways === 1) {
      setSpeakerYPct(50);
    } else if (ways === 3) {
      if (Math.abs(speakerYPct - midrangeYPct) < 15) {
        setTweeterYPct(15);
        setMidrangeYPct(36);
        setSpeakerYPct(64);
      }
    } else if (ways === 2) {
      if (speakerYPct === 64 && tweeterYPct === 15) {
        setTweeterYPct(20);
        setSpeakerYPct(50);
      }
    }
  };
  const [crossoverType, setCrossoverType] = useState<'1st_order' | '2nd_butter' | '2nd_lr' | '4th_lr'>('2nd_lr');
  const [fc, setFc] = useState<number>(2500);
  const [fcLow, setFcLow] = useState<number>(500);
  const [fcHigh, setFcHigh] = useState<number>(4000);
  const [zTweeter, setZTweeter] = useState<number>(8);
  const [zMidrange, setZMidrange] = useState<number>(8);
  const [zWoofer, setZWoofer] = useState<number>(8);
  const [enableZobel, setEnableZobel] = useState<boolean>(false);
  const [zobelRe, setZobelRe] = useState<number>(5.8);
  const [zobelLe, setZobelLe] = useState<number>(0.6);
  const [enableLPad, setEnableLPad] = useState<boolean>(false);
  const [lpadAttenuation, setLpadAttenuation] = useState<number>(3);
  const [lpadZLoad, setLpadZLoad] = useState<number>(8);

  // Bandpass State
  const [bandpassOrder, setBandpassOrder] = useState<4 | 6>(4);
  const [bandpassS, setBandpassS] = useState<number>(0.707);
  const [bandpassA, setBandpassA] = useState<number>(2.0);
  const [bandpassTopology, setBandpassTopology] = useState<Bandpass6Topology>('parallel');
  const [bandpassDf, setBandpassDf] = useState<number>(0.65);
  const [bandpassQtPrime, setBandpassQtPrime] = useState<number>(0);

  // Sidebar layout (collapsible & resizable sections)
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('aclab_sidebar_w'));
    return Number.isFinite(saved) && saved >= 300 && saved <= 620 ? saved : 380;
  });
  const [speakerCollapsed, setSpeakerCollapsed] = useState<boolean>(false);
  const [boxCollapsed, setBoxCollapsed] = useState<boolean>(false);
  const [speakerSplitRatio, setSpeakerSplitRatio] = useState<number>(() => {
    const saved = Number(localStorage.getItem('aclab_sidebar_split'));
    return Number.isFinite(saved) && saved >= 0.2 && saved <= 0.8 ? saved : 0.48;
  });
  const [activeResizer, setActiveResizer] = useState<'sidebar' | 'split' | null>(null);
  const [isDriverDbOpen, setIsDriverDbOpen] = useState<boolean>(false);

  // Altavoces personalizados guardados en localStorage (con Eminence Alpha-10A completo por defecto)
  const [customDrivers, setCustomDrivers] = useState<CustomDriver[]>(() => {
    const defaultAlpha10A: CustomDriver = {
      id: 'custom_eminence_alpha_10a',
      brand: 'Eminence',
      model: 'Alpha-10A',
      isCustom: true,
      params: {
        diaNominal: '10.0", 254 mm',
        zNominal: 8,
        pe: 150,
        pProg: 300,
        fs: 50,
        freqMin: 57,
        freqMax: 4500,
        sens: 95.6,
        magWeight: 20,
        gapHeight: 6.4,
        vcDiameter: 38,
        re: 5.31,
        le: 0.66,
        qms: 5.21,
        qes: 0.66,
        qts: 0.59,
        vas: 82.2,
        vd: 114.0,
        cms: 0.46,
        bl: 7.5,
        mms: 22,
        xmax: 3.2,
        sd: 355.4,
        xlim: 9.1,
        driverVolDisplaced: 0.95,
        overallDiameter: 256.8,
        baffleCutout: 231.9,
        driverDepth: 99.1,
      },
    };

    try {
      const saved = localStorage.getItem('custom_drivers');
      const parsed: CustomDriver[] = saved ? JSON.parse(saved) : [];
      let foundAlpha = false;
      const enriched = parsed.map((d) => {
        if (
          d.brand.toLowerCase().includes('eminence') &&
          d.model.toLowerCase().replace(/[-\s]/g, '').includes('alpha10')
        ) {
          foundAlpha = true;
          return {
            ...d,
            params: { ...defaultAlpha10A.params, ...d.params },
          };
        }
        return d;
      });
      const finalList = foundAlpha ? enriched : [defaultAlpha10A, ...enriched];
      localStorage.setItem('custom_drivers', JSON.stringify(finalList));
      return finalList;
    } catch {
      return [defaultAlpha10A];
    }
  });

  const handleCustomDriversChange = (updated: CustomDriver[]) => {
    setCustomDrivers(updated);
    try {
      localStorage.setItem('custom_drivers', JSON.stringify(updated));
    } catch (err) {
      console.error('Error al guardar custom_drivers en localStorage:', err);
    }
  };
  const [preset, setPreset] = useState<string>('hifi8');

  // Speaker parameters
  const [params, setParams] = useState<SpeakerParams>({
    fs: 38,
    vas: 45,
    qms: 3.8,
    qes: 0.40,
    qts: 0.36,
    sd: 215,
    xmax: 5.5,
    re: 5.8,
    le: 0.6,
    bl: 8.5,
    mms: 28,
    cms: 0.62,
    pe: 80,
    xlim: 10
  });

  const [driverConfig, setDriverConfig] = useState<string>('single');

  // Sliders and tuning overrides
  const [targetQtc, setTargetQtc] = useState<number>(0.707);
  const [customSealed, setCustomSealed] = useState<boolean>(false);
  const [customSealedVbState, setCustomSealedVbState] = useState<number | null>(null);
  const [customVbState, setCustomVbState] = useState<number | null>(null);
  const [customFbState, setCustomFbState] = useState<number | null>(null);
  const [customPorted, setCustomPorted] = useState<boolean>(false);

  // Ports configuration
  const [portCount, setPortCount] = useState<number | ''>(1);
  const [portDiameter, setPortDiameter] = useState<number | ''>(7.5);
  const [portShape, setPortShape] = useState<'round' | 'rectangular' | 'custom'>('round');
  const [portWidth, setPortWidth] = useState<number | ''>(10);
  const [portHeight, setPortHeight] = useState<number | ''>(5);
  const [portArea, setPortArea] = useState<number | ''>(50);
  const [flaredEnds, setFlaredEnds] = useState<0 | 1 | 2 | 3>(0);
  const [useCustomPortLength, setUseCustomPortLength] = useState<boolean>(false);
  const [customPortLength, setCustomPortLength] = useState<number | ''>('');

  // Radiador Pasivo
  const [prTuning, setPrTuning] = useState<'port' | 'radiator'>('port');
  const [prDia, setPrDia] = useState<number>(20);
  const [prVas, setPrVas] = useState<number>(45);
  const [prFs, setPrFs] = useState<number>(25);
  const [prMms, setPrMms] = useState<number>(35);


  // Woodworking parameters
  const [woodMode, setWoodMode] = useState<'calc' | 'input'>('calc');
  const [woodShape, setWoodShape] = useState<WoodShape>('rectangular');
  const [woodConstraint, setWoodConstraint] = useState<string>('none');
  const [woodRatio, setWoodRatio] = useState<'golden' | 'classic' | 'cube'>('golden');
  const [dampingType, setDampingType] = useState<'none' | 'light' | 'moderate' | 'heavy'>('none');
  const [classicalModel, setClassicalModel] = useState<boolean>(false);

  const getDampingFactor = () => {
    switch (dampingType) {
      case 'light': return 1.05;
      case 'moderate': return 1.12;
      case 'heavy': return 1.20;
      default: return 1.00;
    }
  };
  const dampingFactor = classicalModel ? 1.0 : getDampingFactor();

  // Lock sizes for Auto Wood
  const [woodLockVal1, setWoodLockVal1] = useState<number | ''>(40);
  const [woodLockVal2, setWoodLockVal2] = useState<number | ''>(30);
  const [woodLockVal3, setWoodLockVal3] = useState<number | ''>(20);

  // Manual dimensions
  const [woodExtHeight, setWoodExtHeight] = useState<number | ''>(42);
  const [woodExtWidth, setWoodExtWidth] = useState<number | ''>(32);
  const [woodExtDepth, setWoodExtDepth] = useState<number | ''>(28);

  const [woodTrapExtHeight, setWoodTrapExtHeight] = useState<number | ''>(40);
  const [woodTrapExtWidth, setWoodTrapExtWidth] = useState<number | ''>(45);
  const [woodTrapExtRearWidth, setWoodTrapExtRearWidth] = useState<number | ''>(30);
  const [woodTrapExtDepthTop, setWoodTrapExtDepthTop] = useState<number | ''>(18);
  const [woodTrapExtDepthBot, setWoodTrapExtDepthBot] = useState<number | ''>(32);

  const [woodThickness, setWoodThickness] = useState<number | ''>(15);
  const [woodExtra, setWoodExtra] = useState<number | ''>(3.5);
  const [enableBracing, setEnableBracing] = useState<boolean>(false);
  const [bracingCount, setBracingCount] = useState<number>(2);

  const [speakerYPct, setSpeakerYPct] = useState<number>(50);
  const [portYPct, setPortYPct] = useState<number>(85);
  const [portSpacingPct, setPortSpacingPct] = useState<number>(50);

  // Midrange & Tweeter/Driver T/S + Positioning state
  const [midFs, setMidFs] = useState<number>(120);
  const [midVas, setMidVas] = useState<number>(5);
  const [midQts, setMidQts] = useState<number>(0.45);
  const [midTargetQtc, setMidTargetQtc] = useState<number>(0.707);
  const [midRe, setMidRe] = useState<number>(6.2);
  const [midLe, setMidLe] = useState<number>(0.4);
  const [midSens, setMidSens] = useState<number>(91);
  const [midPe, setMidPe] = useState<number>(60);

  const [tweeterFs, setTweeterFs] = useState<number>(1200);
  const [tweeterRe, setTweeterRe] = useState<number>(6.4);
  const [tweeterLe, setTweeterLe] = useState<number>(0.08);
  const [tweeterSens, setTweeterSens] = useState<number>(93);
  const [tweeterPe, setTweeterPe] = useState<number>(50);

  const midParams = useMemo<MidrangeParams>(() => ({
    fs: midFs,
    vas: midVas,
    qts: midQts,
    targetQtc: midTargetQtc,
    re: midRe,
    le: midLe,
    sens: midSens,
    zNominal: zMidrange,
    pe: midPe,
  }), [midFs, midVas, midQts, midTargetQtc, midRe, midLe, midSens, zMidrange, midPe]);

  const tweeterParams = useMemo<TweeterParams>(() => ({
    fs: tweeterFs,
    re: tweeterRe,
    le: tweeterLe,
    sens: tweeterSens,
    zNominal: zTweeter,
    pe: tweeterPe,
  }), [tweeterFs, tweeterRe, tweeterLe, tweeterSens, zTweeter, tweeterPe]);
  const [useCustomMidVol, setUseCustomMidVol] = useState<boolean>(false);
  const [customMidVol, setCustomMidVol] = useState<number | ''>('');
  const [tweeterYPct, setTweeterYPct] = useState<number>(20);
  const [midrangeYPct, setMidrangeYPct] = useState<number>(45);
  const [portLocation, setPortLocation] = useState<'front' | 'rear'>('front');
  const [midCabinetDepth, setMidCabinetDepth] = useState<number | ''>('');
  const [midSealed, setMidSealed] = useState<boolean>(true);

  // Shared state for technical report exporting
  const cabinetRef = useRef<WoodCabinetData | null>(null);
  const [cabinetData, setCabinetData] = useState<WoodCabinetData | null>(null);
  const handleCabinetDataChange = useCallback((data: WoodCabinetData | null) => {
    cabinetRef.current = data;
    setCabinetData(data);
  }, []);
  const crossoverRef = useRef<(() => CrossoverExportData) | null>(null);
  const handleRegisterCrossover = useCallback((exp: () => CrossoverExportData) => {
    crossoverRef.current = exp;
  }, []);

  // Sync lang to document element and storage
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('lang', lang);
  }, [lang]);

  // Sync unitSystem to storage
  useEffect(() => {
    localStorage.setItem('unitSystem', unitSystem);
  }, [unitSystem]);

  const handlePresetChange = (presetId: string, newParams: SpeakerParams | null) => {
    setPreset(presetId);
    setCustomSealed(false);
    setCustomSealedVbState(null);
    setCustomVbState(null);
    setCustomFbState(null);
    setCustomPorted(false);
    if (newParams) {
      // Compute Qts automatically if Qms and Qes are provided but Qts is missing
      const updatedParams: SpeakerParams = { ...newParams };
      if (updatedParams.qms && updatedParams.qes && (updatedParams.qts === undefined || updatedParams.qts === null)) {
        updatedParams.qts = Math.round((updatedParams.qms * updatedParams.qes) / (updatedParams.qms + updatedParams.qes) * 1000) / 1000;
      }
      setParams(updatedParams);

      // Seleccionar alineación recomendada según Qts (Keele B4 <= 0.49, Compacto práctico > 0.49)
      const optAlign: VentedAlignmentType = (updatedParams.qts && updatedParams.qts > 0.49) ? 'COMPACT' : 'B4';
      if (updatedParams.qts && updatedParams.qts > 0) {
        setVentedAlignment(optAlign);
      }

      // Auto-calcular puerto óptimo (sin soplidos) acorde a los parámetros del altavoz seleccionado
      if (updatedParams.fs > 0 && updatedParams.vas > 0 && updatedParams.qts > 0) {
        try {
          const wasm = getWasm();
          const res = wasm.calc_alineacion_ventilada_ex(updatedParams.fs, updatedParams.vas, updatedParams.qts, optAlign, 0);
          const targetVb = (woodMode === 'input' && cabinetData?.valid && cabinetData.vNeto > 0)
            ? cabinetData.vNeto
            : (res.vb > 0 ? res.vb : 40);
          const targetFb = (updatedParams.qts >= 0.45 && res.fb > updatedParams.fs * 1.1)
            ? updatedParams.fs
            : (res.fb > 0 ? res.fb : updatedParams.fs);
          const maxLen = (cabinetData?.valid && cabinetData.dInt > 6)
            ? Math.max(cabinetData.dInt - 3.5, 8)
            : 38.0;
          const optPort = calcOptimalPortForSpeaker(targetVb, targetFb, updatedParams, flaredEnds, 2.0, maxLen);
          setPortCount(optPort.numPorts);
          setPortDiameter(optPort.diameter);
          if (optPort.length > 0) {
            setCustomPortLength(Number(optPort.length.toFixed(1)));
          }
          setUseCustomPortLength(false);
          setCustomPorted(false);
          setCustomVbState(null);
          setCustomFbState(null);
        } catch {
          // Mantiene configuración actual si el motor WASM aún no está listo
        }
      }

      // Sincronizar impedancia del Woofer y parámetros de la Red Zobel con el altavoz seleccionado
      if (updatedParams.zNominal && updatedParams.zNominal > 0) {
        setZWoofer(updatedParams.zNominal);
      } else if (updatedParams.re && updatedParams.re > 0) {
        setZWoofer(updatedParams.re <= 4.2 ? 4 : 8);
      }
      if (updatedParams.re && updatedParams.re > 0) {
        setZobelRe(updatedParams.re);
      }
      if (updatedParams.le && updatedParams.le > 0) {
        setZobelLe(updatedParams.le);
      }
      // Automatically toggle pro parameters if specifications exist
      if (updatedParams.diaNominal) {
        // Preset contains nominal specs, could enable pro calculations UI
      }
    } else {
      setParams({
        fs: 0,
        vas: 0,
        qms: 0,
        qes: 0,
        qts: 0,
        sd: 0,
        xmax: 0,
        re: 0,
        le: 0
      });
    }
  };

  // Adjust parameters based on driver configuration (Parallel/Series/Isobaric)
  const getAdjustedParams = (): SpeakerParams => {
    const adj = { ...params };
    if (!adj.fs || !adj.vas || !adj.qts) return adj;

    if (driverConfig === 'parallel_2') {
      adj.vas = params.vas * 2;
    } else if (driverConfig === 'series_2') {
      adj.vas = params.vas * 2;
    } else if (driverConfig === 'isobaric') {
      adj.vas = params.vas * 0.5;
    }
    return adj;
  };

  const adjParams = getAdjustedParams();

  // Validate parameters
  const validationError = (!params.fs || !params.vas || !params.qts)
    ? translate("Completa los parámetros mínimos del altavoz (Fs, Vas, Qts).", lang)
    : null;



  const driverMinVb = useMemo<number>(() => {
    if (adjParams.driverVolDisplaced && adjParams.driverVolDisplaced > 0) {
      return adjParams.driverVolDisplaced * 2.5;
    }
    if (adjParams.overallDiameter && adjParams.overallDiameter > 0 && adjParams.driverDepth && adjParams.driverDepth > 0) {
      const r = adjParams.overallDiameter / 2.0;
      const cylLitres = (Math.PI * r * r * adjParams.driverDepth) / 1e6;
      return cylLitres * 1.2;
    }
    return 0;
  }, [adjParams.driverVolDisplaced, adjParams.overallDiameter, adjParams.driverDepth]);

  const formatVentedAlignmentLabel = useCallback((align: VentedAlignmentType): string => {
    switch (align) {
      case 'QB3': return 'High Output (QB3)';
      case 'B4': return 'High Fidelity (B4)';
      case 'SBB4': return 'Extended Bass (SBB4)';
      case 'B6': return '6.º Orden HP Activo (B6)';
      case 'COMPACT': return 'Compacto (Práctico)';
    }
  }, []);

  const dampingLevel = dampingTypeToLevel(dampingType);

  // Frecuencia de sintonía óptima (Fb) según los parámetros Thiele-Small del altavoz y la alineación activa
  // Si se refuerza con subwoofer externo, optimiza Fb como satélite/top (control de excursión en 60-100 Hz)
  const optimalDriverFb = useMemo<number>(() => {
    if (validationError || !adjParams.fs || !adjParams.vas || !adjParams.qts) return 38;
    if (externalSubwoofer) {
      return Math.min(95, Math.max(55, Math.round(adjParams.fs * 1.12 * 10) / 10));
    }
    try {
      const wasm = getWasm();
      const res = wasm.calc_alineacion_ventilada_model(adjParams.fs, adjParams.vas, adjParams.qts, ventedAlignment, driverMinVb, dampingLevel, classicalModel);
      return res.fb > 0 ? Math.round(res.fb * 10) / 10 : 38;
    } catch {
      return 38;
    }
  }, [validationError, adjParams.fs, adjParams.vas, adjParams.qts, ventedAlignment, driverMinVb, externalSubwoofer, dampingLevel, classicalModel]);

  const handleExternalSubwooferChange = (enabled: boolean) => {
    setExternalSubwoofer(enabled);
    if (enabled && adjParams.fs > 0) {
      const subFb = Math.min(95, Math.max(55, Math.round(adjParams.fs * 1.12 * 10) / 10));
      setUseCustomPortLength(false);
      if (customPorted || woodMode === 'input') {
        setCustomFbState(subFb);
      }
    } else if (!enabled) {
      setUseCustomPortLength(false);
      setCustomFbState(null);
    }
  };

  // Manual wood volume calculation (needed for link overrides)
  const getManualWoodNetVolume = () => {
    const thickness = (woodThickness || 0) / 10;
    const extra = woodExtra || 0;
    let bruto = 0;
    let dInt = 0;
    if (woodShape === 'rectangular') {
      const hExt = woodExtHeight || 0;
      const wExt = woodExtWidth || 0;
      const dExt = woodExtDepth || 0;
      const hInt = hExt - (2 * thickness);
      const wInt = wExt - (2 * thickness);
      dInt = dExt - (2 * thickness);
      if (hInt > 0 && wInt > 0 && dInt > 0) {
        bruto = (hInt * wInt * dInt) / 1000;
      }
    } else {
      const hExt = woodTrapExtHeight || 0;
      const wFrontExt = woodTrapExtWidth || 0;
      const wRearExt = woodTrapExtRearWidth || wFrontExt;
      const d1Ext = woodTrapExtDepthTop || 0;
      const d2Ext = woodTrapExtDepthBot || 0;
      const hInt = hExt - (2 * thickness);
      const wFrontInt = Math.max(0, wFrontExt - (2 * thickness));
      const wRearInt = Math.max(0, wRearExt - (2 * thickness));
      const d1Int = Math.max(0, d1Ext - (2 * thickness));
      const d2Int = Math.max(0, d2Ext - (2 * thickness));
      if (hInt > 0 && wFrontInt > 0 && wRearInt > 0 && d1Int > 0 && d2Int > 0) {
        const wAvg = (wFrontInt + wRearInt) / 2;
        dInt = (d1Int + d2Int) / 2;
        bruto = (hInt * wAvg * dInt) / 1000;
      }
    }

    if (bruto <= 0) return 0;

    // En modo de medidas manuales ('input'), usa customFbState si fue fijado por el usuario o la Fb óptima del altavoz
    const targetFb = customFbState ?? optimalDriverFb;
    const pCount = Number(portCount) || 0;
    const pDia = portShape === 'round'
      ? (Number(portDiameter) || 0)
      : portShape === 'custom'
        ? (2 * Math.sqrt((Number(portArea) || 0) / Math.PI))
        : (2 * Math.sqrt(((Number(portWidth) || 0) * (Number(portHeight) || 0)) / Math.PI));

    // Delegación 100% al motor de Rust para resolver el volumen neto físico y volumen de puerto sin divergencias
    const res = calcVolumenNetoMadera(
      bruto,
      extra,
      boxType,
      targetFb,
      pCount,
      pDia,
      flaredEnds,
      dInt,
      useCustomPortLength,
      Number(customPortLength) || 0,
      dampingFactor
    );

    return res.vNetoFisico;
  };

  const manualNetVol = getManualWoodNetVolume();

  // --- CALCULAR CAJA SELLADA ---
  const sealedData = useMemo<CalculatedSealed>(() => {
    if (validationError || !adjParams.fs || !adjParams.vas || !adjParams.qts) {
      return { valid: false, Vb: 0, Fc: 0, Qtc: targetQtc, F3: 0 };
    }

    const wasm = getWasm();

    if (woodMode === 'input' && manualNetVol > 0) {
      const sealedVb = manualNetVol * dampingFactor;
      const result = wasm.calc_caja_sellada_ex(adjParams.fs, adjParams.vas, adjParams.qts, sealedVb, targetQtc, dampingLevel, classicalModel);
      return {
        valid: true,
        Vb: sealedVb,
        Fc: result.fc,
        Qtc: result.qtc,
        F3: result.f3
      };
    } else if (customSealed && customSealedVbState !== null && customSealedVbState > 0) {
      const sealedVb = customSealedVbState;
      const result = wasm.calc_caja_sellada_ex(adjParams.fs, adjParams.vas, adjParams.qts, sealedVb, targetQtc, dampingLevel, classicalModel);
      return {
        valid: true,
        Vb: sealedVb,
        Fc: result.fc,
        Qtc: result.qtc,
        F3: result.f3
      };
    } else {
      if (adjParams.qts >= targetQtc) {
        return { valid: false, Vb: 0, Fc: 0, Qtc: targetQtc, F3: 0 };
      }
      
      const tempResult = wasm.calc_caja_sellada_ex(adjParams.fs, adjParams.vas, adjParams.qts, 10.0, targetQtc, dampingLevel, classicalModel);
      const optimalVb = tempResult.vb_optimo;
      
      const result = wasm.calc_caja_sellada_ex(adjParams.fs, adjParams.vas, adjParams.qts, optimalVb, targetQtc, dampingLevel, classicalModel);

      return {
        valid: true,
        Vb: optimalVb,
        Fc: result.fc,
        Qtc: result.qtc,
        F3: result.f3
      };
    }
  }, [validationError, adjParams.fs, adjParams.vas, adjParams.qts, woodMode, manualNetVol, dampingFactor, customSealed, customSealedVbState, targetQtc, dampingLevel, classicalModel]);

  // --- CALCULAR CAJA VENTILADA ---
  const portedData = useMemo<CalculatedPorted>(() => {
    if (validationError || !adjParams.fs || !adjParams.vas || !adjParams.qts) {
      return { valid: false, Vb: 0, Fb: 0, F3: 0, Fs: adjParams.fs || 0, Qts: adjParams.qts || 0, Vas: adjParams.vas || 0, alignment: '' };
    }

    let VbPorted: number;
    let FbPorted: number;
    let F3Ported: number;
    let alignmentActive: string;
    let activeHpEnabled = false;
    let hpFx = 0;
    let hpQx = 0;
    let clampedToMinVol = false;

    const wasm = getWasm();

    if (woodMode === 'input' && manualNetVol > 0) {
      VbPorted = manualNetVol * dampingFactor;
      // Sintonizar a la Fb personalizada o a la sugerida para ese Vb según la alineación
      const suggestedFbForVb = (!externalSubwoofer && VbPorted > 0)
        ? calcSuggestFbByAlignment(adjParams.fs, adjParams.vas, adjParams.qts, VbPorted, ventedAlignment)
        : optimalDriverFb;
      FbPorted = customFbState ?? (suggestedFbForVb > 0 ? suggestedFbForVb : optimalDriverFb);
      if (ventedAlignment === 'B6' && !externalSubwoofer && customFbState === null) {
        activeHpEnabled = true;
        hpFx = 1.07 * FbPorted;
        hpQx = 1.93;
        F3Ported = wasm.calc_f3_ventilada_b6_ex(adjParams.fs, adjParams.qts, VbPorted, FbPorted, adjParams.vas, hpFx, hpQx, dampingLevel, classicalModel);
      } else {
        F3Ported = estimateF3(adjParams.fs, adjParams.qts, VbPorted, FbPorted, adjParams.vas, dampingType, classicalModel);
      }
      const baseAlignmentLabel = externalSubwoofer
        ? 'Satélite + Subwoofer'
        : formatVentedAlignmentLabel(ventedAlignment);
      alignmentActive = customFbState !== null
        ? `${baseAlignmentLabel} (Fb Manual)`
        : baseAlignmentLabel;
    } else {
      if (customPorted) {
        VbPorted = customVbState ?? 45;
        const suggestedFbForVb = (!externalSubwoofer && VbPorted > 0)
          ? calcSuggestFbByAlignment(adjParams.fs, adjParams.vas, adjParams.qts, VbPorted, ventedAlignment)
          : optimalDriverFb;
        FbPorted = customFbState ?? (suggestedFbForVb > 0 ? suggestedFbForVb : optimalDriverFb);
        F3Ported = estimateF3(adjParams.fs, adjParams.qts, VbPorted, FbPorted, adjParams.vas, dampingType, classicalModel);
        alignmentActive = 'Manual';
      } else {
        const result = wasm.calc_alineacion_ventilada_model(adjParams.fs, adjParams.vas, adjParams.qts, ventedAlignment, driverMinVb, dampingLevel, classicalModel);
        VbPorted = result.vb;
        FbPorted = externalSubwoofer ? optimalDriverFb : result.fb;
        activeHpEnabled = !externalSubwoofer && result.active_hp;
        hpFx = activeHpEnabled ? result.hp_fx : 0;
        hpQx = activeHpEnabled ? result.hp_qx : 0;
        clampedToMinVol = result.clamped_to_min_vol;
        F3Ported = externalSubwoofer
          ? estimateF3(adjParams.fs, adjParams.qts, VbPorted, FbPorted, adjParams.vas, dampingType, classicalModel)
          : result.f3;
        alignmentActive = externalSubwoofer
          ? 'Satélite + Subwoofer'
          : formatVentedAlignmentLabel(ventedAlignment);
      }
    }

    if (useCustomPortLength && Number(customPortLength) > 0) {
      const pDia = portShape === 'round'
        ? (Number(portDiameter) || 0)
        : portShape === 'custom'
          ? (2 * Math.sqrt((Number(portArea) || 0) / Math.PI))
          : (2 * Math.sqrt(((Number(portWidth) || 0) * (Number(portHeight) || 0)) / Math.PI));
      const pCount = Number(portCount) || 1;
      if (pDia > 0 && VbPorted > 0) {
        const kCorrection = getKCorrection(flaredEnds);
        const Lv_cm = Number(customPortLength);
        const fbCalc = Math.sqrt((23562.5 * Math.pow(pDia, 2) * pCount) / (VbPorted * (Lv_cm + kCorrection * pDia)));
        if (fbCalc > 0 && !isNaN(fbCalc) && isFinite(fbCalc)) {
          FbPorted = fbCalc;
          F3Ported = activeHpEnabled && hpFx > 0 && hpQx > 0
            ? wasm.calc_f3_ventilada_b6_ex(adjParams.fs, adjParams.qts, VbPorted, FbPorted, adjParams.vas, hpFx, hpQx, dampingLevel, classicalModel)
            : estimateF3(adjParams.fs, adjParams.qts, VbPorted, FbPorted, adjParams.vas, dampingType, classicalModel);
        }
      }
    }

    return {
      valid: true,
      Vb: VbPorted,
      Fb: FbPorted,
      F3: F3Ported,
      Fs: adjParams.fs,
      Qts: adjParams.qts,
      Vas: adjParams.vas,
      alignment: alignmentActive,
      activeHpEnabled,
      hpFx,
      hpQx,
      clampedToMinVol,
    };
  }, [validationError, adjParams.fs, adjParams.vas, adjParams.qts, woodMode, manualNetVol, dampingFactor, dampingLevel, dampingType, classicalModel, customPorted, customVbState, customFbState, optimalDriverFb, ventedAlignment, driverMinVb, externalSubwoofer, formatVentedAlignmentLabel, useCustomPortLength, customPortLength, portShape, portDiameter, portArea, portWidth, portHeight, portCount, flaredEnds, t]);

  const customSealedVb = customSealed ? (customSealedVbState ?? (sealedData.valid ? sealedData.Vb : 30)) : (sealedData.valid ? sealedData.Vb : 30);

  const setCustomSealedVb = useCallback((val: number) => {
    setCustomSealedVbState(val > 0 ? val : null);
  }, [setCustomSealedVbState]);

  const handleCustomSealedChange = useCallback((val: boolean) => {
    setCustomSealed(val);
    if (!val) {
      setCustomSealedVbState(null);
    }
  }, [setCustomSealed, setCustomSealedVbState]);

  const customVb = customPorted ? (customVbState ?? Math.round((portedData.Vb || 45) * 10) / 10) : Math.round((portedData.Vb || 45) * 10) / 10;
  const customFb = customPorted ? (customFbState ?? Math.round((portedData.Fb || 38) * 10) / 10) : Math.round((portedData.Fb || 38) * 10) / 10;

  const optimalVb = portedData.Vb;
  const optimalFb = portedData.Fb;

  const setCustomVb = (val: number | ((prev: number) => number)) => {
    setCustomVbState(prev => {
      const current = prev ?? Math.round((optimalVb || 45) * 10) / 10;
      return typeof val === 'function' ? val(current) : val;
    });
  };

  const setCustomFb = (val: number | ((prev: number) => number)) => {
    setCustomFbState(prev => {
      const current = prev ?? Math.round((optimalFb || 38) * 10) / 10;
      return typeof val === 'function' ? val(current) : val;
    });
  };

  // --- CALCULAR CAJA PASO BANDA (BANDPASS) ---
  const bandpassData = useMemo<CalculatedBandpass>(() => {
    if (validationError || !adjParams.fs || !adjParams.vas || !adjParams.qts) {
      return { valid: false, order: bandpassOrder, Vf: 0, Vr: 0, Fb: 0, F0: 0, delta_f: 0, Fl: 0, Fh: 0 };
    }

    const wasm = getWasm();

    try {
      if (bandpassOrder === 4) {
        const effectiveQt = bandpassQtPrime > 0 ? Math.max(bandpassQtPrime, adjParams.qts + 0.01) : Math.max(0.8, adjParams.qts + 0.1);
        const res = wasm.calc_bandpass_4_df(adjParams.fs, adjParams.vas, adjParams.qts, bandpassDf, bandpassQtPrime);
        return {
          valid: true,
          order: 4,
          Vf: res.vf,
          Vr: res.vr,
          Fb: res.fb,
          F0: res.f0,
          delta_f: res.delta_f,
          df: bandpassDf,
          qtPrime: effectiveQt
        };
      } else {
        const res = wasm.calc_bandpass_6_topology(adjParams.fs, adjParams.vas, adjParams.qts, bandpassTopology);
        return {
          valid: true,
          order: 6,
          Vf: res.vf,
          Vr: res.vr,
          Fb: 0,
          Fl: res.fl,
          Fh: res.fh,
          topology: bandpassTopology
        };
      }
    } catch (e) {
      console.error("Bandpass calculation error:", e);
      return { valid: false, order: bandpassOrder, Vf: 0, Vr: 0, Fb: 0, F0: 0, delta_f: 0, Fl: 0, Fh: 0 };
    }
  }, [validationError, adjParams.fs, adjParams.vas, adjParams.qts, bandpassOrder, bandpassDf, bandpassQtPrime, bandpassTopology]);

  const deferredSealedData = useDeferredValue(sealedData);
  const deferredPortedData = useDeferredValue(portedData);
  const deferredBandpassData = useDeferredValue(bandpassData);
  const deferredAdjParams = useDeferredValue(adjParams);

  const getPortLengthCalculation = () => {
    if (useCustomPortLength && Number(customPortLength) > 0) {
      const displayLv = convertTo(Number(customPortLength), 'length', unitSystem);
      const unitLabel = getUnitLabel('length', unitSystem);
      return `${displayLv.toFixed(1)} ${unitLabel} (${t("Personalizada")})`;
    }
    const pCount = Number(portCount) || 0;
    const volRef = boxType === 'bandpass'
      ? (bandpassData.valid ? bandpassData.Vf : 0)
      : (portedData.valid ? portedData.Vb : 0);
    const fbRef = boxType === 'bandpass'
      ? (bandpassData.valid ? (bandpassData.order === 6 ? (bandpassData.Fh || 0) : bandpassData.Fb) : 0)
      : (portedData.valid ? portedData.Fb : 0);

    if (pCount > 0 && volRef > 0 && fbRef > 0) {
      const pDia = portShape === 'round'
        ? (Number(portDiameter) || 0)
        : portShape === 'custom'
          ? (2 * Math.sqrt((Number(portArea) || 0) / Math.PI))
          : (2 * Math.sqrt(((Number(portWidth) || 0) * (Number(portHeight) || 0)) / Math.PI));

      if (pDia > 0) {
        const Lv = calcPortLength(volRef, fbRef, pDia, flaredEnds, pCount);
        
        const displayLv = convertTo(Lv, 'length', unitSystem);
        const unitLabel = getUnitLabel('length', unitSystem);

        if (Lv <= 0) {
          return t("Excesivamente corto");
        } else if (Lv > 120) {
          return `${displayLv.toFixed(1)} ${unitLabel} (${t("Excede caja")})`;
        } else {
          return `${displayLv.toFixed(1)} ${unitLabel}`;
        }
      }
    }
    return 'N/A';
  };

  const portLength = getPortLengthCalculation();

  // --- CÁLCULO SÍNCRONO DE RADIADOR PASIVO CON MOTOR RUST/WASM ---
  const { prFbNatural, prMasaAnadidaG } = useMemo(() => {
    if (!portedData.valid || portedData.Vb <= 0 || prDia <= 0 || prVas <= 0 || prMms <= 0) {
      return { prFbNatural: 0, prMasaAnadidaG: 0 };
    }
    const w = getWasmSafe();
    if (!w) return { prFbNatural: 0, prMasaAnadidaG: 0 };
    try {
      const res = w.calc_radiador_pasivo(portedData.Vb, prVas, prFs, prDia, prMms);
      const out = {
        prFbNatural: res.fb || 0,
        prMasaAnadidaG: Math.max(0, res.masa_añadida || 0),
      };
      res.free();
      return out;
    } catch {
      return { prFbNatural: 0, prMasaAnadidaG: 0 };
    }
  }, [portedData.valid, portedData.Vb, prDia, prVas, prFs, prMms]);

  const currentPortVelocity = useMemo(() => {
    if (boxType !== 'ported' || prTuning === 'radiator' || !portedData.valid || portedData.Fb <= 0) return 0;
    const pDia = portShape === 'round'
      ? (Number(portDiameter) || 0)
      : portShape === 'custom'
        ? (2 * Math.sqrt((Number(portArea) || 0) / Math.PI))
        : (2 * Math.sqrt(((Number(portWidth) || 0) * (Number(portHeight) || 0)) / Math.PI));
    const pCount = Number(portCount) || 1;
    if (pDia > 0 && deferredAdjParams.sd && deferredAdjParams.xmax) {
      try {
        const wasm = getWasm();
        return wasm.calc_velocidad_puerto(portedData.Fb, deferredAdjParams.sd, deferredAdjParams.xmax, pCount, pDia);
      } catch {
        return (0.008 * portedData.Fb * deferredAdjParams.sd * deferredAdjParams.xmax) / (pCount * pDia * pDia);
      }
    }
    const areaM2 = pDia > 0 ? pCount * Math.PI * Math.pow(pDia / 200, 2) : 0.0044;
    return calcVentAirVelocity(portedData.Fb, deferredAdjParams, portedData.Vb, portedData.Fb, areaM2, deferredAdjParams.pe || 100, dampingType, classicalModel);
  }, [boxType, prTuning, portedData, portShape, portDiameter, portArea, portWidth, portHeight, portCount, deferredAdjParams, dampingType, classicalModel]);

  const handleCustomPortedChange = useCallback((val: boolean) => {
    setCustomPorted(val);
    if (!val) {
      setCustomVbState(null);
      setCustomFbState(null);
    }
  }, [setCustomPorted, setCustomVbState, setCustomFbState]);

  const handleExportReport = () => {
    console.log("handleExportReport: triggered");
    try {
      // Recopilar datos del crossover si está registrado
      let xoverData: CrossoverExportData | null = null;
      if (crossoverRef.current) {
        xoverData = crossoverRef.current();
      }

      // Longitud del puerto, diámetro equivalente, velocidad del aire (misma referencia que la UI)
      let pLen = 'N/A';
      const vp: number | null = currentPortVelocity > 0 ? currentPortVelocity : null;
      const pCount = Number(portCount) || 0;
      if (useCustomPortLength && Number(customPortLength) > 0) {
        pLen = `${Number(customPortLength).toFixed(1)} cm`;
      } else if (pCount > 0 && portedData.valid && portedData.Vb > 0) {
        const pDia = portShape === 'round'
          ? (Number(portDiameter) || 0)
          : portShape === 'custom'
            ? (2 * Math.sqrt((portArea || 0) / Math.PI))
            : (2 * Math.sqrt(((portWidth || 0) * (portHeight || 0)) / Math.PI));

        if (pDia > 0) {
          const Lv = calcPortLength(portedData.Vb, portedData.Fb, pDia, flaredEnds, pCount);
          if (Lv <= 0) {
            pLen = t("Excesivamente corto");
          } else {
            pLen = `${Lv.toFixed(1)} cm`;
          }
        }
      }

      const activeDriverInfo = customDrivers.find(d => d.id === preset);
      const driverName = activeDriverInfo ? `${activeDriverInfo.brand} ${activeDriverInfo.model}` : undefined;

      const htmlContent = generateReportHTML(
        lang,
        unitSystem,
        params,
        boxType,
        sealedData,
        portedData,
        bandpassData,
        dampingType,
        classicalModel,
        cabinetRef.current,
        xoverData ? {
          crossoverWays: xoverData.crossoverWays,
          crossoverType: xoverData.crossoverType,
          fc: xoverData.fc,
          fcLow: xoverData.fcLow,
          fcHigh: xoverData.fcHigh,
          zTweeter: xoverData.zTweeter,
          zMidrange: xoverData.zMidrange,
          zWoofer: xoverData.zWoofer,
          enableZobel: xoverData.enableZobel,
          re: xoverData.re,
          le: xoverData.le,
          enableLPad: xoverData.enableLPad,
          attenuation: xoverData.attenuation,
          zLoad: xoverData.zLoad,
          xoverResults: xoverData.xoverResults,
          zobelResults: xoverData.zobelResults,
          lpadResults: xoverData.lpadResults,
          midParams: crossoverWays === 3 ? midParams : undefined,
          tweeterParams: crossoverWays >= 2 ? tweeterParams : undefined,
        } : null,
        pCount,
        portShape,
        portDiameter || 0,
        portWidth || 0,
        portHeight || 0,
        portArea || 0,
        pLen,
        vp,
        {
          prTuning,
          prDia,
          prVas,
          prFs,
          prMms,
          prFbNatural,
          prMasaAnadidaG,
        },
        {
          driverName,
          driverConfig,
          powerW: Number(adjParams.pe) || 80,
          externalSubwoofer,
          flaredEnds,
          useExtendedZ: true,
        }
      );

      printReportHtml(htmlContent);
    } catch (e: unknown) {
      console.error("handleExportReport: error", e);
      const errMsg = e instanceof Error ? e.message : String(e);
      alert(t("Ocurrió un error al generar el reporte: ") + errMsg);
    }
  };

  if (wasmError) {
    return (
      <div className="container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: '2rem', textAlign: 'center' }}>
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '3rem', maxWidth: '600px', width: '100%', boxShadow: '0 8px 32px rgba(0,0,0,0.2)', backdropFilter: 'blur(8px)' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', marginBottom: '1.5rem' }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h1 style={{ fontFamily: 'var(--font-title)', fontSize: '1.75rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '1rem' }}>
            {t("Error al inicializar el Motor Acústico")}
          </h1>
          <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', lineHeight: 1.6 }}>
            {t("No se pudo cargar el motor matemático de alto rendimiento (WebAssembly). Esto puede ocurrir por restricciones del navegador o porque faltan archivos del compilador.")}
          </p>
          <div style={{ background: 'rgba(0,0,0,0.15)', borderLeft: '3px solid var(--danger)', padding: '1rem', borderRadius: '6px', textAlign: 'left', marginBottom: '2rem', wordBreak: 'break-all' }}>
            <code style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontFamily: 'monospace' }}>
              {wasmError}
            </code>
          </div>
          <button 
            onClick={() => window.location.reload()} 
            style={{ padding: '0.75rem 2rem', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer', transition: 'transform 0.2s', fontFamily: 'inherit' }}
            onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
            onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}
          >
            {t("Reintentar cargar aplicación")}
          </button>
        </div>
      </div>
    );
  }

  // Telemetry metrics for StatusBar
  const activeVb = boxType === 'sealed' ? sealedData.Vb : boxType === 'ported' ? portedData.Vb : (bandpassData.Vf + bandpassData.Vr);
  const activeF3 = boxType === 'sealed' ? sealedData.F3 : boxType === 'ported' ? portedData.F3 : (bandpassData.Fl || 0);
  const activeFb = boxType === 'ported' ? portedData.Fb : boxType === 'bandpass' ? bandpassData.Fb : undefined;
  const activeQtc = boxType === 'sealed' ? sealedData.Qtc : undefined;

  // Guardar proyecto a archivo .aclab permitiendo elegir la ruta
  const handleSaveProject = async () => {
    const projectData = {
      format: 'AcousticLAB_Project',
      version: '3.0',
      timestamp: new Date().toISOString(),
      params,
      boxType,
      customSealed,
      customSealedVbState,
      customVb,
      customFb,
      customPorted,
      ventedAlignment,
      externalSubwoofer,
      portCount,
      portDiameter,
      portShape,
      portWidth,
      portHeight,
      portArea,
      portLength,
      flaredEnds,
      useCustomPortLength,
      customPortLength,
      crossoverWays,
      crossoverType,
      fc,
      fcLow,
      fcHigh,
      zTweeter,
      zMidrange,
      zWoofer,
      enableZobel,
      zobelRe,
      zobelLe,
      enableLPad,
      lpadAttenuation,
      lpadZLoad,
      woodMode,
      woodThickness,
      dampingType,
      midFs,
      midVas,
      midQts,
      midTargetQtc,
      midRe,
      midLe,
      midSens,
      midPe,
      tweeterFs,
      tweeterRe,
      tweeterLe,
      tweeterSens,
      tweeterPe,
    };

    const jsonContent = JSON.stringify(projectData, null, 2);
    const activeDriver = customDrivers.find(d => d.id === preset);
    const brandName = (activeDriver?.brand || 'Generic').replace(/[^a-zA-Z0-9_-]/g, '_');
    const modelName = (activeDriver?.model || 'Driver').replace(/[^a-zA-Z0-9_-]/g, '_');
    const defaultFileName = `AcousticLAB_${brandName}_${modelName}.aclab`;

    // 1. Entorno de escritorio Tauri: abrir diálogo nativo para elegir ruta
    if ('__TAURI_INTERNALS__' in window) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const savedPath = await invoke<string | null>('save_project_dialog', {
          defaultName: defaultFileName,
          content: jsonContent,
        });
        if (savedPath) {
          alert(`${t("Proyecto guardado en:")}\n${savedPath}`);
        }
        return;
      } catch (err) {
        console.warn('Fallo en diálogo nativo Tauri, usando fallback:', err);
      }
    }

    // 2. Navegador moderno (File System Access API): elegir ruta
    const win = window as unknown as {
      showSaveFilePicker?: (opts?: unknown) => Promise<{
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    };
    if (typeof win.showSaveFilePicker === 'function') {
      try {
        const handle = await win.showSaveFilePicker({
          suggestedName: defaultFileName,
          types: [
            {
              description: 'AcousticLAB Project',
              accept: { 'application/json': ['.aclab'] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(jsonContent);
        await writable.close();
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    // 3. Fallback clásico de descarga directa
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Abrir proyecto desde archivo .aclab
  const handleLoadProject = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.params) setParams(data.params);
        if (data.boxType) setBoxType(data.boxType);
        if (data.customSealed !== undefined) setCustomSealed(Boolean(data.customSealed));
        if (data.customSealedVbState !== undefined) setCustomSealedVbState(data.customSealedVbState);
        if (data.customVb !== undefined) setCustomVb(data.customVb);
        if (data.customFb !== undefined) setCustomFb(data.customFb);
        if (data.customPorted !== undefined) setCustomPorted(data.customPorted);
        if (data.ventedAlignment) setVentedAlignment(data.ventedAlignment);
        if (data.externalSubwoofer !== undefined) setExternalSubwoofer(data.externalSubwoofer);
        if (data.crossoverWays !== undefined) setCrossoverWays(data.crossoverWays);
        if (data.crossoverType) setCrossoverType(data.crossoverType);
        if (data.fc !== undefined) setFc(data.fc);
        if (data.fcLow !== undefined) setFcLow(data.fcLow);
        if (data.fcHigh !== undefined) setFcHigh(data.fcHigh);
        if (data.zTweeter !== undefined) setZTweeter(data.zTweeter);
        if (data.zMidrange !== undefined) setZMidrange(data.zMidrange);
        if (data.zWoofer !== undefined) setZWoofer(data.zWoofer);
        if (data.enableZobel !== undefined) setEnableZobel(data.enableZobel);
        if (data.zobelRe !== undefined) setZobelRe(data.zobelRe);
        if (data.zobelLe !== undefined) setZobelLe(data.zobelLe);
        if (data.enableLPad !== undefined) setEnableLPad(data.enableLPad);
        if (data.lpadAttenuation !== undefined) setLpadAttenuation(data.lpadAttenuation);
        if (data.lpadZLoad !== undefined) setLpadZLoad(data.lpadZLoad);
        if (data.midFs !== undefined) setMidFs(data.midFs);
        if (data.midVas !== undefined) setMidVas(data.midVas);
        if (data.midQts !== undefined) setMidQts(data.midQts);
        if (data.midTargetQtc !== undefined) setMidTargetQtc(data.midTargetQtc);
        if (data.midRe !== undefined) setMidRe(data.midRe);
        if (data.midLe !== undefined) setMidLe(data.midLe);
        if (data.midSens !== undefined) setMidSens(data.midSens);
        if (data.midPe !== undefined) setMidPe(data.midPe);
        if (data.tweeterFs !== undefined) setTweeterFs(data.tweeterFs);
        if (data.tweeterRe !== undefined) setTweeterRe(data.tweeterRe);
        if (data.tweeterLe !== undefined) setTweeterLe(data.tweeterLe);
        if (data.tweeterSens !== undefined) setTweeterSens(data.tweeterSens);
        if (data.tweeterPe !== undefined) setTweeterPe(data.tweeterPe);
        alert(t("Proyecto .aclab cargado con éxito."));
      } catch {
        alert(t("Error al abrir el archivo de proyecto .aclab"));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Iniciar nuevo proyecto
  const handleNewProject = () => {
    if (window.confirm(t("¿Deseas iniciar un nuevo proyecto? Se restablecerán los parámetros actuales."))) {
      setBoxType('sealed');
      setVentedAlignment('QB3');
      setCustomSealed(false);
      setCustomSealedVbState(null);
      setCustomVbState(null);
      setCustomFbState(null);
      setCustomPorted(false);
      handlePresetChange('custom_eminence_alpha_10a', null);
    }
  };

  const CONVERTIBLE_UNIT_LABELS = new Set(['cm', 'mm', 'in', 'L', 'ft³', 'cc', 'cu in', 'cm²', 'in²']);
  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const badge = target?.closest('.unit-badge');
    if (!badge) return;
    const label = badge.textContent?.trim() || '';
    if (CONVERTIBLE_UNIT_LABELS.has(label)) {
      e.preventDefault();
      e.stopPropagation();
      setUnitSystem(prev => nextUnitSystem(prev));
    }
  };

  const handleContainerContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    e.preventDefault();
  };

  const startSidebarResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    let latestWidth = startWidth;
    setActiveResizer('sidebar');
    document.body.style.cursor = 'col-resize';

    const onMouseMove = (moveEvent: MouseEvent) => {
      const next = Math.min(620, Math.max(300, Math.round(startWidth + (moveEvent.clientX - startX))));
      latestWidth = next;
      setSidebarWidth(next);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      setActiveResizer(null);
      localStorage.setItem('aclab_sidebar_w', String(latestWidth));
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const resetSidebarWidth = () => {
    setSidebarWidth(380);
    localStorage.setItem('aclab_sidebar_w', '380');
  };

  const startSectionSplitResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = sidebarRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const usableHeight = Math.max(100, rect.height - 54);
    const startY = e.clientY;
    const startRatio = speakerSplitRatio;
    let latestRatio = startRatio;
    setActiveResizer('split');
    document.body.style.cursor = 'row-resize';

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaRatio = (moveEvent.clientY - startY) / usableHeight;
      const next = Math.min(0.8, Math.max(0.2, Number((startRatio + deltaRatio).toFixed(3))));
      latestRatio = next;
      setSpeakerSplitRatio(next);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      setActiveResizer(null);
      localStorage.setItem('aclab_sidebar_split', String(latestRatio));
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const resetSectionSplit = () => {
    setSpeakerSplitRatio(0.48);
    localStorage.setItem('aclab_sidebar_split', '0.48');
  };

  const speakerPanelStyle: React.CSSProperties | undefined = speakerCollapsed
    ? undefined
    : boxCollapsed
      ? { flex: '1 1 0' }
      : { flex: `${speakerSplitRatio} 1 0` };

  const boxPanelStyle: React.CSSProperties | undefined = boxCollapsed
    ? undefined
    : speakerCollapsed
      ? { flex: '1 1 0' }
      : { flex: `${1 - speakerSplitRatio} 1 0` };

  return (
    <div className="container" onClick={handleContainerClick} onContextMenu={handleContainerContextMenu}>
      <Header 
        lang={lang} 
        setLang={setLang} 
        unitSystem={unitSystem}
        setUnitSystem={setUnitSystem}
        onExportReport={handleExportReport}
        workspaceView={workspaceView}
        setWorkspaceView={setWorkspaceView}
        boxType={boxType}
        setBoxType={handleBoxTypeChange}
        ventedAlignment={ventedAlignment}
        setVentedAlignment={setVentedAlignment}
        crossoverWays={crossoverWays}
        setCrossoverWays={handleCrossoverWaysChange}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
        onNewProject={handleNewProject}
        onOpenDriverDatabase={() => setIsDriverDbOpen(true)}
      />

      <div
        className="dashboard-grid"
        style={{
          '--sidebar-col-w': `${sidebarWidth}px`,
        } as React.CSSProperties}
      >
        <div className="cad-left-sidebar" ref={sidebarRef}>
        {/* SECCIÓN SUPERIOR: PARÁMETROS DEL DRIVER */}
        <SpeakerParamsForm 
          lang={lang}
          unitSystem={unitSystem}
          params={params}
          onParamsChange={setParams}
          driverConfig={driverConfig}
          onDriverConfigChange={setDriverConfig}
          validationError={validationError}
          preset={preset}
          onPresetChange={handlePresetChange}
          customDrivers={customDrivers}
          onCustomDriversChange={handleCustomDriversChange}
          crossoverWays={crossoverWays}
          setCrossoverWays={handleCrossoverWaysChange}
          midFs={midFs}
          setMidFs={setMidFs}
          midVas={midVas}
          setMidVas={setMidVas}
          midQts={midQts}
          setMidQts={setMidQts}
          midTargetQtc={midTargetQtc}
          setMidTargetQtc={setMidTargetQtc}
          midRe={midRe}
          setMidRe={setMidRe}
          midLe={midLe}
          setMidLe={setMidLe}
          midSens={midSens}
          setMidSens={setMidSens}
          midPe={midPe}
          setMidPe={setMidPe}
          zMidrange={zMidrange}
          setZMidrange={setZMidrange}
          tweeterFs={tweeterFs}
          setTweeterFs={setTweeterFs}
          tweeterRe={tweeterRe}
          setTweeterRe={setTweeterRe}
          tweeterLe={tweeterLe}
          setTweeterLe={setTweeterLe}
          tweeterSens={tweeterSens}
          setTweeterSens={setTweeterSens}
          tweeterPe={tweeterPe}
          setTweeterPe={setTweeterPe}
          zTweeter={zTweeter}
          setZTweeter={setZTweeter}
          isCollapsed={speakerCollapsed}
          onToggleCollapse={() => setSpeakerCollapsed((prev) => !prev)}
          panelStyle={speakerPanelStyle}
        />

        {!speakerCollapsed && !boxCollapsed && (
          <div
            className={`sidebar-section-resizer${activeResizer === 'split' ? ' active' : ''}`}
            onMouseDown={startSectionSplitResize}
            onDoubleClick={resetSectionSplit}
            title={lang === 'es' ? 'Arrastra para ajustar altura (doble clic para restablecer)' : 'Drag to resize height (double-click to reset)'}
            role="separator"
            aria-orientation="horizontal"
          />
        )}

        {/* SECCIÓN INFERIOR: CAJA DE DISEÑO */}
        <BoxParamsForm
          lang={lang}
          unitSystem={unitSystem}
          boxType={boxType}
          setBoxType={handleBoxTypeChange}
          customSealed={customSealed}
          setCustomSealed={handleCustomSealedChange}
          customSealedVb={customSealedVb}
          setCustomSealedVb={setCustomSealedVb}
          customVb={customVb}
          setCustomVb={setCustomVb}
          customFb={customFb}
          setCustomFb={setCustomFb}
          customPorted={customPorted}
          setCustomPorted={handleCustomPortedChange}
          params={adjParams}
          portedData={portedData}
          sealedData={sealedData}
          bandpassData={bandpassData}
          cabinetData={cabinetData}
          ventedAlignment={ventedAlignment}
          setVentedAlignment={setVentedAlignment}
          externalSubwoofer={externalSubwoofer}
          setExternalSubwoofer={handleExternalSubwooferChange}
          isLinkedToCabinet={woodMode === 'input' && manualNetVol > 0}
          targetQtc={targetQtc}
          setTargetQtc={setTargetQtc}
          bandpassOrder={bandpassOrder}
          setBandpassOrder={setBandpassOrder}
          bandpassS={bandpassS}
          setBandpassS={setBandpassS}
          bandpassA={bandpassA}
          setBandpassA={setBandpassA}
          bandpassTopology={bandpassTopology}
          setBandpassTopology={setBandpassTopology}
          bandpassDf={bandpassDf}
          setBandpassDf={setBandpassDf}
          bandpassQtPrime={bandpassQtPrime}
          setBandpassQtPrime={setBandpassQtPrime}
          classicalModel={classicalModel}
          setClassicalModel={setClassicalModel}
          
          portCount={portCount}
          setPortCount={setPortCount}
          portDiameter={portDiameter}
          setPortDiameter={setPortDiameter}
          portShape={portShape === 'custom' ? 'round' : portShape}
          setPortShape={setPortShape}
          portWidth={portWidth}
          setPortWidth={setPortWidth}
          portHeight={portHeight}
          setPortHeight={setPortHeight}
          portArea={portArea}
          setPortArea={setPortArea}
          portLength={portLength}
          flaredEnds={flaredEnds}
          setFlaredEnds={setFlaredEnds}
          useCustomPortLength={useCustomPortLength}
          setUseCustomPortLength={setUseCustomPortLength}
          customPortLength={customPortLength}
          setCustomPortLength={setCustomPortLength}
          enableBracing={enableBracing}
          onEnableBracingChange={setEnableBracing}
          bracingCount={bracingCount}
          onBracingCountChange={setBracingCount}

          prTuning={prTuning}
          setPrTuning={setPrTuning}
          prDia={prDia}
          setPrDia={setPrDia}
          prVas={prVas}
          setPrVas={setPrVas}
          prFs={prFs}
          setPrFs={setPrFs}
          prMms={prMms}
          setPrMms={setPrMms}
          prFbNatural={prFbNatural}
          prMasaAnadidaG={prMasaAnadidaG}

          // SUBPESTAÑAS CENTRALES
          activeTab={activeTab}
          setActiveTab={setActiveTab}

          // Ebanistería props
          woodMode={woodMode}
          setWoodMode={setWoodMode}
          woodShape={woodShape}
          setWoodShape={setWoodShape}
          woodConstraint={woodConstraint}
          setWoodConstraint={setWoodConstraint}
          woodRatio={woodRatio}
          setWoodRatio={setWoodRatio}
          woodThickness={woodThickness}
          setWoodThickness={setWoodThickness}
          woodExtra={woodExtra}
          setWoodExtra={setWoodExtra}
          woodLockVal1={woodLockVal1}
          setWoodLockVal1={setWoodLockVal1}
          woodLockVal2={woodLockVal2}
          setWoodLockVal2={setWoodLockVal2}
          woodLockVal3={woodLockVal3}
          setWoodLockVal3={setWoodLockVal3}
          woodExtHeight={woodExtHeight}
          setWoodExtHeight={setWoodExtHeight}
          woodExtWidth={woodExtWidth}
          setWoodExtWidth={setWoodExtWidth}
          woodExtDepth={woodExtDepth}
          setWoodExtDepth={setWoodExtDepth}
          woodTrapExtHeight={woodTrapExtHeight}
          setWoodTrapExtHeight={setWoodTrapExtHeight}
          woodTrapExtWidth={woodTrapExtWidth}
          setWoodTrapExtWidth={setWoodTrapExtWidth}
          woodTrapExtRearWidth={woodTrapExtRearWidth}
          setWoodTrapExtRearWidth={setWoodTrapExtRearWidth}
          woodTrapExtDepthTop={woodTrapExtDepthTop}
          setWoodTrapExtDepthTop={setWoodTrapExtDepthTop}
          woodTrapExtDepthBot={woodTrapExtDepthBot}
          setWoodTrapExtDepthBot={setWoodTrapExtDepthBot}

          // Damping props
          dampingType={dampingType}
          setDampingType={setDampingType}

          // Crossover props
          crossoverWays={crossoverWays}
          setCrossoverWays={handleCrossoverWaysChange}
          crossoverType={crossoverType}
          setCrossoverType={setCrossoverType}
          fc={fc}
          setFc={setFc}
          fcLow={fcLow}
          setFcLow={setFcLow}
          fcHigh={fcHigh}
          setFcHigh={setFcHigh}
          zTweeter={zTweeter}
          setZTweeter={setZTweeter}
          zMidrange={zMidrange}
          setZMidrange={setZMidrange}
          zWoofer={zWoofer}
          setZWoofer={setZWoofer}
          enableZobel={enableZobel}
          setEnableZobel={setEnableZobel}
          zobelRe={zobelRe}
          setZobelRe={setZobelRe}
          zobelLe={zobelLe}
          setZobelLe={setZobelLe}
          enableLPad={enableLPad}
          setEnableLPad={setEnableLPad}
          lpadAttenuation={lpadAttenuation}
          setLpadAttenuation={setLpadAttenuation}
          lpadZLoad={lpadZLoad}
          setLpadZLoad={setLpadZLoad}
          speakerYPct={speakerYPct}
          setSpeakerYPct={setSpeakerYPct}
          portYPct={portYPct}
          setPortYPct={setPortYPct}
          portSpacingPct={portSpacingPct}
          setPortSpacingPct={setPortSpacingPct}
          portLocation={portLocation}
          setPortLocation={setPortLocation}
          midFs={midFs}
          setMidFs={setMidFs}
          midVas={midVas}
          setMidVas={setMidVas}
          midQts={midQts}
          setMidQts={setMidQts}
          midTargetQtc={midTargetQtc}
          setMidTargetQtc={setMidTargetQtc}
          midParams={midParams}
          tweeterParams={tweeterParams}
          useCustomMidVol={useCustomMidVol}
          setUseCustomMidVol={setUseCustomMidVol}
          customMidVol={customMidVol}
          setCustomMidVol={setCustomMidVol}
          tweeterYPct={tweeterYPct}
          setTweeterYPct={setTweeterYPct}
          midrangeYPct={midrangeYPct}
          setMidrangeYPct={setMidrangeYPct}
          midCabinetDepth={midCabinetDepth}
          setMidCabinetDepth={setMidCabinetDepth}
          midSealed={midSealed}
          setMidSealed={setMidSealed}
          isCollapsed={boxCollapsed}
          onToggleCollapse={() => setBoxCollapsed((prev) => !prev)}
          panelStyle={boxPanelStyle}
        />
        </div>

        <div
          className={`panel-resizer${activeResizer === 'sidebar' ? ' active' : ''}`}
          onMouseDown={startSidebarResize}
          onDoubleClick={resetSidebarWidth}
          title={lang === 'es' ? 'Arrastra para redimensionar panel lateral (doble clic para restablecer 380px)' : 'Drag to resize sidebar (double-click to reset 380px)'}
          role="separator"
          aria-orientation="vertical"
        />

        {/* CONTENIDOS DERECHA */}
        <main className={`dashboard-main workspace-${workspaceView}`}>
          {/* Gráfico de simulación acústica */}
          {(workspaceView === 'split' || workspaceView === 'simulation') && (
            <SimulationChart 
              lang={lang}
              workspaceView={workspaceView}
              setWorkspaceView={setWorkspaceView}
              sealedData={boxType === 'sealed' && sealedData.valid ? deferredSealedData : null}
              portedData={boxType === 'ported' && portedData.valid ? deferredPortedData : null}
              bandpassData={boxType === 'bandpass' && bandpassData.valid ? deferredBandpassData : null}
              params={deferredAdjParams}
              dampingType={dampingType}
              classicalModel={classicalModel}
              crossoverWays={crossoverWays}
              crossoverType={crossoverType}
              fc={fc}
              fcLow={fcLow}
              fcHigh={fcHigh}
              midParams={crossoverWays === 3 ? midParams : undefined}
              tweeterParams={crossoverWays >= 2 ? tweeterParams : undefined}
              enableLPad={enableLPad}
              lpadAttenuation={lpadAttenuation}
              baffleWidth={cabinetData?.wExt || Number(woodExtWidth) || 32}
              baffleHeight={cabinetData?.hExt || Number(woodExtHeight) || 42}
              portAreaM2={
                (() => {
                  const pDia = portShape === 'round'
                    ? (Number(portDiameter) || 0)
                    : portShape === 'custom'
                      ? (2 * Math.sqrt((Number(portArea) || 0) / Math.PI))
                      : (2 * Math.sqrt(((Number(portWidth) || 0) * (Number(portHeight) || 0)) / Math.PI));
                  const pCount = Number(portCount) || 1;
                  return pDia > 0 ? pCount * Math.PI * Math.pow(pDia / 200, 2) : 0.0044;
                })()
              }
            />
          )}

          {/* Grilla de Resultados y Diagramas en Paralelo */}
          {(workspaceView === 'split' || workspaceView === 'cabinet' || workspaceView === 'crossover') && (
            <div 
              className="results-diagrams-grid" 
              style={{ 
                display: 'grid', 
                gridTemplateColumns: workspaceView === 'split' ? 'repeat(auto-fit, minmax(360px, 1fr))' : '1fr', 
                gap: '0px', 
                marginTop: '0px', 
                alignItems: 'start' 
              }}
            >
              {/* Panel Izquierdo: Cajón y Plano Técnico */}
              {(workspaceView === 'split' || workspaceView === 'cabinet') && (
                <div
                  className="panel"
                  style={{
                    background: 'var(--card-bg)',
                    border: 'none',
                    borderRight: workspaceView === 'split' ? '1px solid var(--card-border)' : 'none',
                    borderRadius: '0',
                    padding: '0px',
                  }}
                >
                  <div className="cad-dock-header">
                    <div className="cad-dock-title">
                      <span className="cad-dock-icon">≡</span>
                      <span>{t("GABINETE 3D & LISTA DE CORTE")}</span>
                    </div>
                  </div>
                  {workspaceView === 'cabinet' && (
                    <div className="cad-ribbon-group" style={{ padding: '0.35rem 0.65rem', borderBottom: '1px solid var(--card-border)' }}>
                      <span className="cad-ribbon-tag">{t("VISTA:")}</span>
                      <div className="segmented-control" style={{ display: 'inline-flex', width: 'auto', padding: '1px' }}>
                        <button type="button" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('split')}>{t("Estudio")}</button>
                        <button type="button" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('simulation')}>{t("Simulación")}</button>
                        <button type="button" className="active" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('cabinet')}>{t("Gabinete 3D")}</button>
                        <button type="button" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('crossover')}>{t("Crossover")}</button>
                      </div>
                    </div>
                  )}
                  <CabinetTab 
                    lang={lang}
                    unitSystem={unitSystem}
                    params={adjParams}
                    sealedData={sealedData}
                    portedData={portedData}
                    bandpassData={bandpassData}
                    woodMode={woodMode}
                    setWoodMode={setWoodMode}
                    woodShape={woodShape}
                    setWoodShape={setWoodShape}
                    woodConstraint={woodConstraint}
                    setWoodConstraint={setWoodConstraint}
                    woodSource={boxType}
                    woodRatio={woodRatio}
                    setWoodRatio={setWoodRatio}
                    woodLockVal1={woodLockVal1}
                    setWoodLockVal1={setWoodLockVal1}
                    woodLockVal2={woodLockVal2}
                    setWoodLockVal2={setWoodLockVal2}
                    woodLockVal3={woodLockVal3}
                    setWoodLockVal3={setWoodLockVal3}
                    woodExtHeight={woodExtHeight}
                    setWoodExtHeight={setWoodExtHeight}
                    woodExtWidth={woodExtWidth}
                    setWoodExtWidth={setWoodExtWidth}
                    woodExtDepth={woodExtDepth}
                    setWoodExtDepth={setWoodExtDepth}
                    woodTrapExtHeight={woodTrapExtHeight}
                    setWoodTrapExtHeight={setWoodTrapExtHeight}
                    woodTrapExtWidth={woodTrapExtWidth}
                    setWoodTrapExtWidth={setWoodTrapExtWidth}
                    woodTrapExtRearWidth={woodTrapExtRearWidth}
                    setWoodTrapExtRearWidth={setWoodTrapExtRearWidth}
                    woodTrapExtDepthTop={woodTrapExtDepthTop}
                    setWoodTrapExtDepthTop={setWoodTrapExtDepthTop}
                    woodTrapExtDepthBot={woodTrapExtDepthBot}
                    setWoodTrapExtDepthBot={setWoodTrapExtDepthBot}
                    woodThickness={woodThickness}
                    setWoodThickness={setWoodThickness}
                    woodExtra={woodExtra}
                    setWoodExtra={setWoodExtra}
                    portCount={portCount}
                    portDiameter={portDiameter}
                    portShape={portShape}
                    portWidth={portWidth}
                    portHeight={portHeight}
                    portArea={portArea}
                    dampingFactor={dampingFactor}
                    dampingType={dampingType}
                    flaredEnds={flaredEnds}
                    onCabinetDataChange={handleCabinetDataChange}
                    readOnly={true}
                    speakerYPct={speakerYPct}
                    tweeterYPct={tweeterYPct}
                    midrangeYPct={midrangeYPct}
                    crossoverWays={crossoverWays}
                    midSealed={midSealed}
                    midCabinetDepth={midCabinetDepth}
                    useCustomMidVol={useCustomMidVol}
                    customMidVol={customMidVol}
                    midVas={midVas}
                    midQts={midQts}
                    midTargetQtc={midTargetQtc}
                    portYPct={portYPct}
                    portSpacingPct={portSpacingPct}
                    portLocation={portLocation}
                    useCustomPortLength={useCustomPortLength}
                    customPortLength={customPortLength}
                    enableBracing={enableBracing}
                    bracingCount={bracingCount}
                    prTuning={prTuning}
                    prDia={prDia}
                    prVas={prVas}
                    prFs={prFs}
                    prMms={prMms}
                    prFbNatural={prFbNatural}
                    prMasaAnadidaG={prMasaAnadidaG}
                  />
                </div>
              )}

              {/* Panel Derecho: Crossover y Circuito */}
              {(workspaceView === 'split' || workspaceView === 'crossover') && (
                <div className="panel" style={{ background: 'var(--card-bg)', border: 'none', borderRadius: '0', padding: '0px' }}>
                  <div className="cad-dock-header">
                    <div className="cad-dock-title">
                      <span className="cad-dock-icon">≡</span>
                      <span>{t("ESQUEMA CAD DEL DIVISOR (CROSSOVER)")}</span>
                    </div>
                  </div>
                  {workspaceView === 'crossover' && (
                    <div className="cad-ribbon-group" style={{ padding: '0.35rem 0.65rem', borderBottom: '1px solid var(--card-border)' }}>
                      <span className="cad-ribbon-tag">{t("VISTA:")}</span>
                      <div className="segmented-control" style={{ display: 'inline-flex', width: 'auto', padding: '1px' }}>
                        <button type="button" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('split')}>{t("Estudio")}</button>
                        <button type="button" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('simulation')}>{t("Simulación")}</button>
                        <button type="button" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('cabinet')}>{t("Gabinete 3D")}</button>
                        <button type="button" className="active" style={{ flex: '0 0 auto', padding: '0 0.5rem', fontSize: '0.68rem', height: '20px' }} onClick={() => setWorkspaceView('crossover')}>{t("Crossover")}</button>
                      </div>
                    </div>
                  )}
                  <CrossoverTab 
                    lang={lang} 
                    onRegisterExporter={handleRegisterCrossover}
                    readOnly={true}
                    crossoverWaysProp={crossoverWays === 1 ? '1way' : crossoverWays === 3 ? '3way' : '2way'}
                    crossoverTypeProp={crossoverType}
                    fcProp={fc}
                    fcLowProp={fcLow}
                    fcHighProp={fcHigh}
                    zTweeterProp={zTweeter}
                    zMidrangeProp={zMidrange}
                    zWooferProp={zWoofer}
                    enableZobelProp={enableZobel}
                    reProp={zobelRe}
                    leProp={zobelLe}
                    enableLPadProp={enableLPad}
                    attenuationProp={lpadAttenuation}
                    zLoadProp={lpadZLoad}
                  />
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Barra de Estado Inferior de Ingeniería CAD */}
      <StatusBar 
        lang={lang}
        unitSystem={unitSystem}
        setUnitSystem={setUnitSystem}
        boxType={boxType}
        vb={activeVb}
        fb={activeFb}
        f3={activeF3}
        qtc={activeQtc}
        pe={deferredAdjParams.pe}
        xmax={deferredAdjParams.xmax}
        portVelocity={currentPortVelocity}
        onExportReport={handleExportReport}
      />

      <DriverDatabaseModal
        isOpen={isDriverDbOpen}
        onClose={() => setIsDriverDbOpen(false)}
        lang={lang}
        customDrivers={customDrivers}
        onCustomDriversChange={handleCustomDriversChange}
        activePresetId={preset}
        currentParams={params}
        onLoadDriver={(id, nextParams) => handlePresetChange(id, nextParams)}
      />
    </div>
  );
}

export default App;
