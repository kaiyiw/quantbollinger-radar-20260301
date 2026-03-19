
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Play, Square, Activity, Radar, Loader2, RefreshCw, Filter, Search, Download, ArrowRight, ArrowLeft, Eye, FlaskConical, Settings, Zap, TrendingUp, TrendingDown, ArrowDown, ArrowUp, ChevronsUpDown, Code, Database, Shield, Diamond, Layers, FileJson, XCircle, Trash2, Ban } from 'lucide-react';
import { StockResult, ScanStats, LogEntry, FilterType, ScanConfig, MarketStatus, SimpleStock, ViewFilter } from './types';
import { fetchStockHistory, fetchAllStockCodes, updateStockListFromNetwork, ENGINE_VERSION, getAlgorithmConfig, getCacheSize, clearGlobalCache } from './services/realStockEngine';
import { fetchMarketStatus, refineMarketStatus } from './services/marketService';
import { clearChatCache } from './services/geminiService';
import { strategyRegistry } from './services/strategyRegistry'; // IMPORT REGISTRY
import DebugConsole from './components/DebugConsole';
import StockDetailModal from './components/StockDetailModal';
import BacktestDashboard from './components/BacktestDashboard';
import FilterSettingsModal from './components/FilterSettingsModal';
import MarketOverview from './components/MarketOverview';
import BacktestLab from './components/BacktestLab';
import MarketAnalysisModal from './components/MarketAnalysisModal'; // IMPORT NEW MODAL

const STORAGE_KEY = `quant_radar_linux_${ENGINE_VERSION.replace('.', '_')}`; 
const BATCH_SIZE = 30; 

type SortConfig = {
  key: keyof StockResult | 'rScore' | 'consecutiveDays';
  direction: 'asc' | 'desc';
};

function App() {
  const [stats, setStats] = useState<ScanStats>({
    totalScanned: 0, validScanned: 0, foundCount: 0, progress: 0, isScanning: false, isFetchingList: false, totalMarketSize: 0, statusMessage: `系统就绪 ${ENGINE_VERSION}`, cacheSize: 0, realUpCount: 0, realDownCount: 0
  });
  
  const [results, setResults] = useState<StockResult[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  });

  const [scanDate, setScanDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [isBacktestView, setIsBacktestView] = useState(false);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isLabOpen, setIsLabOpen] = useState(false); 
  const [isMarketAnalysisOpen, setIsMarketAnalysisOpen] = useState(false); // NEW STATE

  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'rScore', direction: 'desc' });
  const [marketStatus, setMarketStatus] = useState<MarketStatus | null>(null);
  
  const [allStocks, setAllStocks] = useState<SimpleStock[]>([]);

  // Filters
  const [enableSmartFilter, setEnableSmartFilter] = useState(false); // Strict Filter
  const [activeSector, setActiveSector] = useState<string | null>(null); // Sector Filter
  const [activeStage, setActiveStage] = useState<string | null>(null);   // Stage Filter (New)

  const [viewFilter, setViewFilter] = useState<ViewFilter>({
      showMainBoard: true,
      showChiNext: true,
      showStar: true
  });

  const [scanConfig, setScanConfig] = useState<ScanConfig>({
      scanMainBoard: true,
      scanChiNext: true,
      scanStar: true,
      excludeST: true,
      excludeLowVol: true,
      minPrice: 3.0, 
      enableDiver: true,
      enablePullbackL: true,
      enablePullbackR: true,
      enableBreakout: true
  });

  const [detailModal, setDetailModal] = useState<{isOpen: boolean, stock: StockResult | null}>({ isOpen: false, stock: null });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showDebug, setShowDebug] = useState(true);
  const [diagnosticInput, setDiagnosticInput] = useState('sh600519');
  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL');

  const isScanningRef = useRef(false);
  // Refs for scan statistics
  const cacheHitRef = useRef(0);
  const netHitRef = useRef(0);
  
  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    const entry = { id: crypto.randomUUID(), timestamp: new Date().toLocaleTimeString(), message, type };
    setLogs(prev => [...prev.slice(-499), entry]); 
  }, []);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(results)); }, [results]);
  useEffect(() => { setStats(prev => ({ ...prev, foundCount: results.length })); }, [results.length]);
  useEffect(() => { return () => { isScanningRef.current = false; }; }, []);

  // Sync cache size UI periodically
  useEffect(() => {
      const interval = setInterval(() => {
          setStats(prev => ({ ...prev, cacheSize: getCacheSize() }));
      }, 2000);
      return () => clearInterval(interval);
  }, []);

  useEffect(() => {
      const initList = async () => {
          const list = await fetchAllStockCodes(addLog);
          setAllStocks(list); 
          setStats(prev => ({ ...prev, totalMarketSize: list.length }));
          addLog(`📚 股票清单已预加载: ${list.length} 只`, 'success');
      };
      initList();
  }, [addLog]);

  // v9.31 Real Stats Accumulator Ref
  const realStatsRef = useRef({ up: 0, down: 0 });
  const marketStatusRef = useRef<MarketStatus | null>(null);

  const stopScanning = useCallback(() => {
    isScanningRef.current = false;
    setStats(prev => ({ 
        ...prev, 
        isScanning: false, 
        statusMessage: `扫描停止，共扫描 ${prev.totalScanned} 只` 
    }));
    addLog(`⛔ 扫描手动停止，共扫描 ${stats.totalScanned} 只股票`, 'warning');
  }, [addLog, stats.totalScanned]);

  const handleClearCache = () => {
      if (stats.isScanning) return; // Prevent clearing while scanning
      const klineCount = clearGlobalCache();
      clearChatCache();
      setResults([]);
      localStorage.removeItem(STORAGE_KEY);
      setStats(prev => ({ ...prev, cacheSize: 0, foundCount: 0 }));
      addLog(`🗑️ 缓存已强制清空 (释放 ${klineCount} 条K线数据 + AI对话历史)`, 'warning');
  };

  const startScanning = useCallback(async () => {
    if (isScanningRef.current) return;
    isScanningRef.current = true;
    cacheHitRef.current = 0;
    netHitRef.current = 0;
    realStatsRef.current = { up: 0, down: 0 };

    setResults([]); 
    setIsBacktestView(false); 
    setLogs([]); 
    setMarketStatus(null); 
    setActiveSector(null); // Reset sector filter
    setActiveStage(null);  // Reset stage filter
    marketStatusRef.current = null;
    setEnableSmartFilter(false); 
    
    // Clear Chat Cache
    clearChatCache();
    addLog("🧹 AI 对话历史已重置", 'info');
    
    // Log Active Strategy
    const activeStrat = strategyRegistry.getActive();
    addLog(`🤖 核心引擎加载: ${activeStrat.name} (${activeStrat.version})`, 'success');

    const algoConfig = getAlgorithmConfig();
    addLog('📊 ============ 核心策略参数配置 ============', 'info');
    addLog(`[DIVER] Pierce:${algoConfig.diver.pierceFactor} | RSI<${algoConfig.diver.rsiMax} | Bias<${algoConfig.diver.biasMax}%`, 'info');
    addLog(`[PULLBACK_L] N字:${algoConfig.pullbackL.impulseDays}天>${(algoConfig.pullbackL.impulseMin*100).toFixed(0)}% | 回撤<${algoConfig.pullbackL.retraceMax} | Vol<${algoConfig.pullbackL.volMax}`, 'info');
    addLog(`[PULLBACK_R] N字:${algoConfig.pullbackR.impulseDays}天>${(algoConfig.pullbackR.impulseMin*100).toFixed(0)}% | 回撤<${algoConfig.pullbackR.retraceMax} | Vol>${algoConfig.pullbackR.volMin}`, 'info');
    addLog(`[BREAKOUT] 压缩:${algoConfig.breakout.squeezeDays}天<${algoConfig.breakout.squeezeTh} | Vol>${algoConfig.breakout.volMin} | RSI>${algoConfig.breakout.rsiMin}`, 'info');
    addLog('==============================================', 'info');

    addLog("Code,Name,Date,Open,High,Low,Close,Vol,MA20,Bias,RSI,DIF,DEA,Action", 'info'); 
    
    const isToday = scanDate === new Date().toISOString().split('T')[0];
    const modeText = isToday ? "实时扫描" : `回溯[${scanDate}]`;
    
    setStats(prev => ({ ...prev, isScanning: true, isFetchingList: false, validScanned: 0, progress: 0, statusMessage: `启动${modeText}...`, realUpCount: 0, realDownCount: 0 }));
    
    try {
        const mStatus = await fetchMarketStatus(scanDate);
        setMarketStatus(mStatus);
        marketStatusRef.current = mStatus;
        
        let currentRegime: 'BULL' | 'BEAR' | 'SHOCK' = 'SHOCK';
        if (mStatus.weather === 'SUNNY') currentRegime = 'BULL';
        else if (mStatus.weather === 'THUNDER' || mStatus.weather === 'RAINY') currentRegime = 'BEAR';
        
        const indexChange = mStatus.sh.changePct || 0;
        
        addLog(`📊 大盘战情 [${scanDate}]: ${mStatus.sh.changePct.toFixed(2)}% | 气象: ${mStatus.weather} (Regime: ${currentRegime})`, 'warning');

        const fullList = allStocks.length > 0 ? allStocks : await fetchAllStockCodes(addLog);
        if (fullList.length === 0) {
             setAllStocks(fullList); 
        }

        if (!isScanningRef.current) return;
        
        const filteredList = fullList.filter(s => {
            const code = s.code.toLowerCase();
            const name = s.name;
            if (scanConfig.excludeST && name.toUpperCase().includes('ST')) return false;
            const isMain = code.startsWith('sh60') || code.startsWith('sz00');
            const isChiNext = code.startsWith('sz30');
            const isStar = code.startsWith('sh68');
            if (isMain && !scanConfig.scanMainBoard) return false;
            if (isChiNext && !scanConfig.scanChiNext) return false;
            if (isStar && !scanConfig.scanStar) return false;
            if (code.startsWith('bj') || code.startsWith('sh8') || code.startsWith('sz8') || code.startsWith('sz4')) return false;
            return true;
        });

        setStats(prev => ({ ...prev, isFetchingList: false, totalMarketSize: filteredList.length }));
        addLog(`📋 预筛选完成：${fullList.length} -> ${filteredList.length} 只 (板块/ST过滤)`, 'info');
        
        const scanList = filteredList;
        const batchRunner = async (idx: number) => {
             if (!isScanningRef.current) return;
             if (idx >= scanList.length) {
                isScanningRef.current = false;
                setStats(prev => ({ ...prev, isScanning: false, progress: 100, statusMessage: `扫描完成，共 ${idx} 只` }));
                addLog(`🏁 扫描完成，实际扫描 ${idx} 只股票，其中 ${cacheHitRef.current} 只命中缓存，${netHitRef.current} 只通过网络获取。`, 'success');
                return;
             }
             const end = Math.min(idx + BATCH_SIZE, scanList.length);
             const batch = scanList.slice(idx, end);
             setStats(prev => ({ 
                ...prev, totalScanned: end, progress: (end / scanList.length) * 100, statusMessage: `扫描中 ${end} / ${scanList.length}` 
             }));
             
             if (idx > 0) {
                 if (idx % 210 === 0) {
                    addLog(`⏱️ 进度报告: 已扫描 ${idx} / ${scanList.length} (${((idx/scanList.length)*100).toFixed(0)}%) ... ${cacheHitRef.current} MEM / ${netHitRef.current} NET`, 'info');
                 }
                 if (marketStatusRef.current) {
                     const refinedStatus = refineMarketStatus(marketStatusRef.current, realStatsRef.current.up, realStatsRef.current.down);
                     setMarketStatus(refinedStatus);
                 }
             }
             
             const promises = batch.map(async (stock) => {
                const res = await fetchStockHistory(
                    stock.code, 
                    stock.name, 
                    addLog, 
                    false, 
                    scanDate, 
                    scanConfig, 
                    currentRegime, 
                    indexChange,
                    stock.flowShares || 0, // Fix: Add flowShares argument
                    (source, changePct) => {
                        if (source === 'MEM') cacheHitRef.current++;
                        if (source === 'NET') netHitRef.current++;
                        if (changePct > 0) realStatsRef.current.up++;
                        else if (changePct < 0) realStatsRef.current.down++;
                    },
                    marketStatusRef.current?.boardStatus // CRITICAL FIX: Pass Board Status for RVR
                );
                if (res && stock.industry) {
                    res.industry = stock.industry;
                }
                return res;
             });

             const res = await Promise.all(promises);
             
             setStats(prev => ({ 
                 ...prev, 
                 realUpCount: realStatsRef.current.up, 
                 realDownCount: realStatsRef.current.down 
             }));

             const validRes = res.filter((r): r is StockResult => !!r);
             if (validRes.length > 0) {
                setResults(prev => {
                    const existingIds = new Set(prev.map(r => r.code));
                    const uniqueNew = validRes.filter(r => !existingIds.has(r.code));
                    return [...prev, ...uniqueNew].sort((a, b) => b.deviationPct - a.deviationPct);
                });
                setStats(prev => ({ ...prev, validScanned: prev.validScanned + validRes.length }));
             }
             setTimeout(() => batchRunner(end), 50);
        };
        batchRunner(0);

    } catch (e: any) {
        setStats(prev => ({ ...prev, isScanning: false, statusMessage: '错误' }));
        addLog(`❌ ${e.message}`, 'error');
        isScanningRef.current = false;
    }
  }, [addLog, scanDate, scanConfig, allStocks]);

  const handleUpdateList = async () => {
    if (stats.isScanning) return;
    setStats(prev => ({ ...prev, isFetchingList: true, statusMessage: '更新清单 (EastMoney)...' }));
    try {
        const list = await updateStockListFromNetwork(addLog);
        setAllStocks(list);
        setStats(prev => ({ ...prev, isFetchingList: false, statusMessage: `更新完成` }));
    } catch (e) {
        setStats(prev => ({ ...prev, isFetchingList: false, statusMessage: '更新失败' }));
    }
  };

  const handleDiagnosticSearch = async () => {
    if (!diagnosticInput) return;
    let code = diagnosticInput.trim().toLowerCase();
    if (/^\d{6}$/.test(code)) code = (code.startsWith('6') ? 'sh' : 'sz') + code;
    
    const target = allStocks.find(s => s.code === code);
    const name = target ? target.name : "未知个股";
    
    try {
        // Pass marketStatus even for diagnostic
        const res = await fetchStockHistory(
            code, name, addLog, true, scanDate, 
            { ...scanConfig, excludeST: false, excludeLowVol: false },
            'SHOCK', 0, target?.flowShares || 0, undefined,
            marketStatusRef.current?.boardStatus
        );
        if (res) {
            if (target && target.industry) res.industry = target.industry;
            openDetailModal(res);
        }
        else addLog(`⚠️ 未找到数据或不满足条件`, 'warning');
    } catch (e: any) {
        addLog(`❌ 异常: ${e.message}`, 'error');
    }
  };

  const handleExportAlgoConfig = () => {
      // Use active strategy config export
      const activeStrat = strategyRegistry.getActive();
      const config = activeStrat.getConfig();
      
      const exportData = {
          engineVersion: ENGINE_VERSION,
          timestamp: new Date().toISOString(),
          strategyId: activeStrat.id,
          strategyVersion: activeStrat.version,
          strategyName: activeStrat.name,
          config: config
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `AlgoConfig_${activeStrat.id}_${new Date().toISOString().slice(0,10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const openDetailModal = (stock: StockResult) => {
      setDetailModal({ isOpen: true, stock });
  };

  // v10.2: Handle stock update from refresh
  const handleStockUpdate = (newStock: StockResult) => {
      setResults(prev => prev.map(r => r.code === newStock.code ? newStock : r));
      setDetailModal(prev => ({ ...prev, stock: newStock }));
  };

  const handleExport = () => {
    if (results.length === 0) return;
    
    // Add Data Dictionary Header
    const dictionary = [
        `# QuantRadar Export Data Dictionary (${ENGINE_VERSION})`,
        `# Date: ${new Date().toISOString()}`,
        `# --- Column Definitions ---`,
        `# Stage_Type: Phase classification (EARLY, MID, TURN_UP, etc.)`,
        `# Stage_Desc: Human readable phase description`,
        `# Slope: 20-day Moving Average Slope (%)`,
        `# Dist_MA20: Distance from Close to MA20 (Ratio)`,
        `# Bias_24: (Close - MA20) / MA20 * 100 (%)`,
        `# RSI_6: Relative Strength Index (Period 6)`,
        `# ATR_14: Average True Range (Period 14)`,
        `# Vol_Ratio: Current Vol / MA5 Vol`,
        `# MA_x: Simple Moving Average (x days)`,
        `# KDJ_x: Stochastic Oscillator (9,3,3)`,
        `# Strategy_Type: DIVER (Oversold), PULLBACK_L (Left Retrace), PULLBACK_R (Right Retrace), BREAKOUT (Trend Break)`,
        `# --- End Dictionary ---`
    ].join('\n');

    const headers = [
        'Date', 'Code', 'Name', 'Industry', 'DayOfWeek',
        'Market_Weather', 'Index_SH_Change', 'Index_SZ_Change', 'Market_Sentiment', 'Index_Pattern',
        'Price', 'Open', 'High', 'Low', 'Volume', 'Consecutive_Days',
        'MA5', 'MA10', 'MA20', 'MA30', 'MA60',
        'Slope', 'Dist_MA20', 'Dist_Upper', 
        'RSI_6', 'Bias_24', 'CCI_14', 'ATR_14',
        'KDJ_K', 'KDJ_D', 'KDJ_J', 'MACD_Hist', 
        'Vol_Ratio', 'ATR_Ratio', 'Shadow_Pct',
        'Strategy_Type', 'Stage_Type', 'Stage_Desc', 'Action_Advice', // Added Stage info
        'R_Score', 'Pred_Target_Pct', 'Pred_Risk_Pct',
        'Outcome_Static', 'Max_Return_T5', 'Min_Return_T5', 'Days_Held', 
        'T1_Return', 'T3_Return', 'T5_Return'
    ];
    
    const csvRows = results.map(r => {
        const weather = marketStatus?.weather || 'UNKNOWN';
        const shChange = marketStatus?.sh?.changePct ?? 0;
        const szChange = marketStatus?.sz?.changePct ?? 0;
        const sentiment = marketStatus?.sentiment ?? 50;
        const indexPattern = marketStatus?.sh?.pattern || '';
        const bt = r.backtest;
        const pred = r.prediction;
        const feat = r.features;
        
        return [
            r.scanDate, r.code, r.name, r.industry || 'A股', r.dayOfWeek ?? '',
            weather, shChange, szChange, sentiment, indexPattern,
            r.price, r.open, r.high, r.low, r.volume, r.consecutiveDays || 1,
            r.ma5, r.ma10, r.ma20, r.ma30, r.ma60,
            r.slope, feat?.distMa20 ?? '', feat?.distUpper ?? '', 
            r.rsi, r.bias, r.cci, r.atr,
            r.kdj_k, r.kdj_d, r.kdj_j, r.macd_hist, 
            r.volumeRatio, feat?.atrRatio ?? '', r.shadowPct,
            r.strategyType ?? 'UNKNOWN', r.stage ?? '', r.stageText ?? '', r.actionAdvice,
            r.rScore || 0, pred?.targetPct ?? '', pred?.riskPct ?? '',
            bt?.outcome || 'PENDING', 
            bt?.max_return ?? '', bt?.min_return ?? '', bt?.days_to_result ?? '',
            bt?.t1_return ?? '', bt?.t3_return ?? '', bt?.t5_return ?? ''
        ].join(',');
    });
    
    const csvContent = dictionary + '\n' + headers.join(',') + '\n' + csvRows.join('\n');
    
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + csvContent], { type: 'text/csv' }));
    link.download = `radar_tuning_dataset_${ENGINE_VERSION}_${scanDate}.csv`;
    link.click();
  };

  const getAdviceColor = (advice: string) => {
      if (advice.includes('突破') || advice.includes('主升')) return 'text-rose-300 bg-rose-900/40 border-rose-700';
      if (advice.includes('回踩') || advice.includes('锁仓') || advice.includes('回马枪') || advice.includes('N字') || advice.includes('趋势') || advice.includes('二波')) return 'text-blue-300 bg-blue-900/40 border-blue-700';
      if (advice.includes('超跌') || advice.includes('博弈') || advice.includes('左侧') || advice.includes('恐慌') || advice.includes('拐头')) return 'text-purple-300 bg-purple-900/40 border-purple-700';
      return 'text-slate-300 bg-slate-800 border-slate-700';
  };

  const getStageColor = (stage?: string) => {
      if (!stage) return 'text-slate-500';
      
      // Breakout
      if (stage === 'EARLY') return 'text-emerald-400 font-bold';
      if (stage === 'MID') return 'text-rose-400 font-bold';
      if (stage === 'LATE') return 'text-amber-500 font-bold';
      
      // Pullback
      if (stage === 'SUPPORT') return 'text-emerald-400';
      if (stage === 'TURN_UP') return 'text-rose-400 font-bold';
      if (stage === 'SECOND_WAVE') return 'text-amber-300 font-bold';

      // Diver
      if (stage === 'LEFT_DIVE') return 'text-indigo-400';
      if (stage === 'BOTTOM_STOP') return 'text-emerald-300 font-bold';
      if (stage === 'RIGHT_CONFIRM') return 'text-rose-400 font-bold';

      return 'text-slate-400';
  };

  const isWeakStage = (stage?: string) => {
      return ['SUPPORT', 'MID', 'LATE', 'LEFT_DIVE'].includes(stage || '');
  };

  const handleSort = (key: keyof StockResult | 'rScore' | 'consecutiveDays') => {
    let direction: 'asc' | 'desc' = 'desc';
    if (sortConfig.key === key && sortConfig.direction === 'desc') {
      direction = 'asc';
    }
    setSortConfig({ key, direction });
  };

  // Toggle sector filter
  const toggleSectorFilter = (e: React.MouseEvent, industry: string) => {
      e.stopPropagation(); // Prevent modal opening
      if (activeSector === industry) {
          setActiveSector(null);
      } else {
          setActiveSector(industry);
      }
  };

  const toggleStageFilter = (stageText: string) => {
      if (activeStage === stageText) {
          setActiveStage(null);
      } else {
          setActiveStage(stageText);
      }
  };

  const filteredResults = useMemo(() => {
    let data = results;
    
    // 1. Strategy Filter
    if (activeFilter !== 'ALL') {
        data = results.filter(r => r.strategyType === activeFilter);
    }

    // 2. Smart Filter (Stage Filtering)
    if (enableSmartFilter) {
        // Only keep "Best Entry Stages"
        // Pullback: Turn Up, Second Wave
        // Breakout: Early
        // Diver: Bottom Stop, Right Confirm
        const keepStages = ['TURN_UP', 'SECOND_WAVE', 'EARLY', 'BOTTOM_STOP', 'RIGHT_CONFIRM'];
        data = data.filter(r => r.stage && keepStages.includes(r.stage));
    }

    // 3. Sector Filter
    if (activeSector) {
        data = data.filter(r => r.industry === activeSector);
    }

    // 4. Stage Text Filter (Manual Click)
    if (activeStage) {
        data = data.filter(r => r.stageText === activeStage);
    }

    // 5. View Filter (Board Filter)
    data = data.filter(r => {
        if (r.code.startsWith('sh60') || r.code.startsWith('sz00')) return viewFilter.showMainBoard;
        if (r.code.startsWith('sz30')) return viewFilter.showChiNext;
        if (r.code.startsWith('sh68')) return viewFilter.showStar;
        return true; 
    });

    return [...data].sort((a, b) => {
        let aVal: any = a[sortConfig.key as keyof StockResult];
        let bVal: any = b[sortConfig.key as keyof StockResult];
        if (sortConfig.key === 'rScore') {
            aVal = a.rScore ?? -Infinity;
            bVal = b.rScore ?? -Infinity;
        }
        // Consecutive days defaulting
        if (sortConfig.key === 'consecutiveDays') {
            aVal = a.consecutiveDays || 1;
            bVal = b.consecutiveDays || 1;
        }
        
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
    });
  }, [results, activeFilter, sortConfig, enableSmartFilter, viewFilter, activeSector, activeStage]);

  const summary = useMemo(() => {
      const count = filteredResults.length;
      if (count === 0) return null;
      const validBacktest = filteredResults.filter(r => r.backtest);
      if (validBacktest.length === 0) return { count, t1Up:0, t2Up:0, t3Up:0, t5Up:0, win:0, avgWinDays: '0.0', avgLossDays: '0.0' };
      
      const calcUp = (key: keyof import('./types').BacktestResult) => validBacktest.filter(r => (r.backtest?.[key] as number | null || -999) > 0).length;

      const t1Up = calcUp('t1_return');
      const t2Up = calcUp('t2_return');
      const t3Up = calcUp('t3_return');
      const t5Up = calcUp('t5_return');
      const win = validBacktest.filter(r => r.backtest?.outcome === 'WIN').length;

      const winResults = validBacktest.filter(r => r.backtest?.outcome === 'WIN');
      const lossResults = validBacktest.filter(r => r.backtest?.outcome === 'LOSS');
      const totalWinDays = winResults.reduce((acc, r) => acc + (r.backtest?.days_to_result || 0), 0);
      const totalLossDays = lossResults.reduce((acc, r) => acc + (r.backtest?.days_to_result || 0), 0);
      const avgWinDays = winResults.length ? (totalWinDays / winResults.length).toFixed(1) : '0.0';
      const avgLossDays = lossResults.length ? (totalLossDays / lossResults.length).toFixed(1) : '0.0';
      return { count, t1Up, t2Up, t3Up, t5Up, win, avgWinDays, avgLossDays };
  }, [filteredResults]);

  const FilterTab = ({ type, label, icon: Icon }: { type: FilterType, label: string, icon: any }) => {
     // Dynamic count respects S-Tier + Board Filters
     const count = filteredResults.filter(r => type === 'ALL' ? true : r.strategyType === type).length;
     
     const isActive = activeFilter === type;
     return (
        <button onClick={() => setActiveFilter(type)} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${isActive ? 'bg-indigo-600 text-white shadow-lg' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
           <Icon size={14} /><span>{label}</span><span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${isActive?'bg-white/20':'bg-slate-900'}`}>{count}</span>
        </button>
     );
  };

  const renderSummaryCell = (upCount: number, total: number) => {
      if (!total) return null;
      const pct = ((upCount / total) * 100).toFixed(0);
      return <span className="text-rose-400 font-bold">{upCount} / {pct}%</span>;
  };
  const formatReturn = (val: number | undefined | null) => (val === undefined || val === null) ? '-' : val + '%';
  const getReturnColor = (val: number | undefined | null) => (val === undefined || val === null) ? 'text-slate-500' : (val > 0 ? 'text-rose-400' : 'text-emerald-400');
  const SortIcon = ({ colKey }: { colKey: string }) => {
      if (sortConfig.key !== colKey) return <ChevronsUpDown size={12} className="text-slate-600 ml-1" />;
      return sortConfig.direction === 'asc' ? <ArrowUp size={12} className="text-indigo-400 ml-1" /> : <ArrowDown size={12} className="text-indigo-400 ml-1" />;
  };

  const ViewFilterToggle = ({ label, isOn, onToggle }: { label: string, isOn: boolean, onToggle: () => void }) => (
      <button 
        onClick={onToggle}
        className={`text-[10px] px-2 py-1 rounded border transition-all flex items-center gap-1 ${isOn ? 'bg-slate-700 border-slate-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-400'}`}
      >
        <div className={`w-2 h-2 rounded-full ${isOn ? 'bg-emerald-400' : 'bg-slate-600'}`}></div>
        {label}
      </button>
  );

  return (
    <div className="h-screen flex flex-col bg-slate-900 text-slate-200 font-sans overflow-hidden">
      {/* Header */}
      <header className="flex-none bg-slate-900 border-b border-slate-700 shadow-md h-16 z-20">
        <div className="max-w-7xl mx-auto px-4 h-full flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 p-1.5 rounded-lg shadow-lg"><Radar className="w-5 h-5 text-white" /></div>
            <h1 className="font-bold text-base text-white hidden sm:block">量化布林雷达</h1>
            <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-mono border border-slate-700">{ENGINE_VERSION} Pro</span>
          </div>

          <div className="flex items-center gap-3">
             <div className="flex items-center bg-slate-800 rounded-lg p-1 border border-slate-700 shadow-inner">
                <input type="date" value={scanDate} max={new Date().toISOString().split('T')[0]} onChange={(e) => setScanDate(e.target.value)} disabled={stats.isScanning} className="bg-transparent border-none text-xs text-white focus:ring-0 outline-none w-28 font-mono cursor-pointer px-2" />
                <div className="w-px h-5 bg-slate-600 mx-1"></div>
                {!stats.isScanning ? (
                    <button onClick={startScanning} className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1 rounded-md text-xs font-bold transition-colors">
                        <Play size={14} /> 扫描
                    </button>
                ) : (
                    <button onClick={stopScanning} className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white px-3 py-1 rounded-md text-xs font-bold transition-colors animate-pulse">
                        <Square size={14} /> 停止
                    </button>
                )}
             </div>
             
             <div className="flex items-center gap-1 px-2 text-[10px] text-slate-500 border border-slate-700 rounded bg-slate-900/50" title="统一缓存池大小">
                <Database size={10} className={stats.cacheSize && stats.cacheSize > 0 ? "text-emerald-500" : "text-slate-600"}/>
                <span className="font-mono">{stats.cacheSize || 0}</span>
             </div>
             
             {/* Clear Cache Button */}
             <button 
                onClick={handleClearCache} 
                disabled={stats.isScanning}
                className="p-1.5 rounded bg-slate-800 hover:bg-rose-900/50 border border-slate-700 hover:border-rose-700 text-slate-400 hover:text-rose-400 transition-colors disabled:opacity-50" 
                title="清空K线缓存 & AI历史 (强制刷新)"
             >
                <Trash2 size={14} />
             </button>

             <button onClick={() => setIsLabOpen(true)} className="flex items-center gap-1 px-3 py-1 rounded-lg border bg-rose-900/40 border-rose-700 text-rose-300 text-xs font-bold hover:bg-rose-900/60 transition-all">
                <FlaskConical size={14} /> 量化实验室
             </button>
             <button onClick={() => setIsFilterModalOpen(true)} className={`flex items-center gap-1 px-3 py-1 rounded-lg border text-xs font-bold transition-all ${isFilterModalOpen ? 'bg-slate-700 border-slate-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'}`}>
                <Settings size={14} /> 扫描配置
             </button>
             <div className="hidden md:flex items-center gap-1 bg-slate-800 p-1 rounded-lg border border-slate-700">
                <Search size={14} className="ml-2 text-slate-500" />
                <input type="text" value={diagnosticInput} onChange={(e) => setDiagnosticInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleDiagnosticSearch()} placeholder="诊断代码" className="bg-transparent border-none text-xs text-white w-20 px-2 focus:ring-0 outline-none h-6" />
                <button onClick={handleDiagnosticSearch} className="px-2 py-1 bg-slate-700 hover:bg-slate-600 rounded text-slate-300 text-xs font-bold">Go</button>
             </div>
             <button onClick={handleUpdateList} className="p-2 text-slate-400 hover:text-white"><RefreshCw size={16} className={stats.isFetchingList?"animate-spin":""} /></button>
             
             <button 
                onClick={handleExportAlgoConfig} 
                className="flex items-center gap-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-xs font-bold text-indigo-400 hover:text-white transition-all shadow-sm" 
                title="导出当前算法配置 JSON"
             >
                <FileJson size={14} />
                <span>导出配置</span>
             </button>

             {results.length > 0 && <button onClick={handleExport} className="p-2 text-emerald-400 hover:text-emerald-300"><Download size={16} /></button>}
          </div>
        </div>
        {stats.isScanning && (
            <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-400 transition-all duration-300" style={{ width: `${stats.progress}%` }} />
        )}
      </header>

      <FilterSettingsModal isOpen={isFilterModalOpen} onClose={() => setIsFilterModalOpen(false)} config={scanConfig} setConfig={setScanConfig} />
      <BacktestLab isOpen={isLabOpen} onClose={() => setIsLabOpen(false)} stockList={allStocks} />
      
      {/* Pass scanDate AND existing market counts (from marketStatus) to the modal */}
      <MarketAnalysisModal 
          isOpen={isMarketAnalysisOpen} 
          onClose={() => setIsMarketAnalysisOpen(false)} 
          scanDate={scanDate} 
          marketCounts={marketStatus ? { up: marketStatus.upCount, down: marketStatus.downCount, flat: marketStatus.flatCount || 0 } : null}
      />

      <div className="flex-none bg-slate-900 border-b border-slate-700/50 h-14 z-10">
        <div className="max-w-7xl mx-auto px-4 h-full flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400 whitespace-nowrap min-w-fit">
               {stats.isScanning ? <Loader2 size={14} className="animate-spin text-indigo-400"/> : <Activity size={14}/>}
               {stats.statusMessage}
            </div>
            {results.length > 0 && (
                <div className="flex items-center gap-2">
                    {/* Active Sector Filter Indicator */}
                    {activeSector && (
                        <div className="flex items-center gap-1 bg-indigo-900/50 border border-indigo-600 px-2 py-1 rounded text-xs text-indigo-300 animate-in fade-in">
                            <span>过滤: {activeSector}</span>
                            <button onClick={() => setActiveSector(null)} className="hover:text-white"><XCircle size={12}/></button>
                        </div>
                    )}
                    {/* Active Stage Filter Indicator */}
                    {activeStage && (
                        <div className="flex items-center gap-1 bg-amber-900/50 border border-amber-600 px-2 py-1 rounded text-xs text-amber-300 animate-in fade-in">
                            <span>阶段: {activeStage}</span>
                            <button onClick={() => setActiveStage(null)} className="hover:text-white"><XCircle size={12}/></button>
                        </div>
                    )}

                    <button onClick={() => setIsBacktestView(!isBacktestView)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${isBacktestView ? 'bg-rose-900/50 border-rose-600 text-rose-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-rose-500 hover:text-rose-400'}`}>
                        <Eye size={14} /> 回测验证
                    </button>
                    <div className="w-px h-5 bg-slate-700 mx-1"></div>
                    
                    <button 
                       onClick={() => setEnableSmartFilter(!enableSmartFilter)} 
                       className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                          enableSmartFilter 
                          ? 'bg-slate-900 text-amber-400 border-amber-500 shadow-lg shadow-amber-900/20' 
                          : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-amber-300'
                       }`}
                       title="只显示处于高胜率阶段（如：拐头、二波、突破起步）的股票，自动剔除弱势（支撑测试、左侧深跌）和风险（鱼尾）标的"
                    >
                       <Shield size={14} className={enableSmartFilter ? "fill-amber-400/30" : ""} />
                       <span>严选过滤 (剔除弱势)</span>
                    </button>

                    <div className="w-px h-5 bg-slate-700 mx-1"></div>
                    
                    {/* View Filters */}
                    <div className="flex items-center gap-1 bg-slate-800/50 p-1 rounded-lg border border-slate-700/50 mr-2">
                        <ViewFilterToggle label="主板" isOn={viewFilter.showMainBoard} onToggle={() => setViewFilter({...viewFilter, showMainBoard: !viewFilter.showMainBoard})} />
                        <ViewFilterToggle label="创业" isOn={viewFilter.showChiNext} onToggle={() => setViewFilter({...viewFilter, showChiNext: !viewFilter.showChiNext})} />
                        <ViewFilterToggle label="科创" isOn={viewFilter.showStar} onToggle={() => setViewFilter({...viewFilter, showStar: !viewFilter.showStar})} />
                    </div>

                    <FilterTab type="ALL" label="全部" icon={Filter} />
                    <FilterTab type="DIVER" label="左侧·超跌" icon={TrendingDown} />
                    <FilterTab type="PULLBACK_L" label="左侧·回头" icon={ArrowLeft} />
                    <FilterTab type="PULLBACK_R" label="右侧·回头" icon={ArrowRight} />
                    <FilterTab type="BREAKOUT" label="右侧·突破" icon={Zap} />
                </div>
            )}
        </div>
      </div>

      <main className="flex-1 overflow-hidden relative">
        <div className="absolute inset-0 overflow-y-auto custom-scrollbar">
            <div className="max-w-7xl mx-auto px-4 py-6 pb-48">
                {isBacktestView && <BacktestDashboard results={filteredResults} isOpen={isBacktestView} onClose={() => setIsBacktestView(false)} />}
                <MarketOverview status={marketStatus} onOpenAnalysis={() => setIsMarketAnalysisOpen(true)} /> {/* Pass Handler */}
                
                {results.length > 0 && (
                <div className="rounded-xl border border-slate-700 bg-slate-800/80 shadow-xl backdrop-blur-sm overflow-hidden">
                    <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-900 border-b border-slate-700 sticky top-0 z-20 shadow-md">
                        <tr>
                        <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase bg-slate-900 cursor-pointer hover:text-white" onClick={() => handleSort('rScore')}>
                            代码/名称 <SortIcon colKey="rScore"/>
                        </th>
                        <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase text-right bg-slate-900">入场价 (T)</th>
                        <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900 cursor-pointer hover:text-white" onClick={() => handleSort('consecutiveDays')}>
                            连 <SortIcon colKey="consecutiveDays"/>
                        </th>

                        {isBacktestView ? (
                            <>
                                <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900 border-x border-slate-700">
                                    阶段特征
                                </th>
                                <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">策略建议</th>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">T+1</th>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">T+2</th>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">T+3</th>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">T+5</th>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">MFE/MAE</th>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">止盈/损天数</th>
                                <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">静态结果 (±5%)</th>
                            </>
                        ) : (
                            <>
                                <th className="px-4 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">Bias / Vol</th>
                                <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900 border-x border-slate-700">
                                    阶段特征 (Phase)
                                </th>
                                <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase bg-slate-900 text-center">特征标签</th>
                                <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase text-center bg-slate-900">策略建议</th>
                            </>
                        )}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50 text-sm">
                        {isBacktestView && summary && summary.count > 0 && (
                            <tr className="bg-slate-800 font-medium border-b-2 border-slate-600">
                                <td className="px-6 py-3 text-indigo-300 font-bold">汇总 ({summary.count}只)</td>
                                <td className="px-6 py-3"></td>
                                <td className="px-4 py-3"></td>
                                <td className="px-6 py-3"></td> {/* Stage Column Placeholder */}
                                <td className="px-6 py-3"></td>
                                <td className="px-4 py-3 text-center">{renderSummaryCell(summary.t1Up, summary.count)}</td>
                                <td className="px-4 py-3 text-center">{renderSummaryCell(summary.t2Up, summary.count)}</td>
                                <td className="px-4 py-3 text-center">{renderSummaryCell(summary.t3Up, summary.count)}</td>
                                <td className="px-4 py-3 text-center">{renderSummaryCell(summary.t5Up, summary.count)}</td>
                                <td className="px-4 py-3 text-center"></td>
                                <td className="px-4 py-3 text-center text-xs">
                                    <span className="text-rose-400 font-bold">{summary.avgWinDays}</span> / <span className="text-emerald-400 font-bold">{summary.avgLossDays}</span>
                                </td>
                                <td className="px-6 py-3 text-center text-rose-400 font-bold">{summary.win} 胜</td>
                            </tr>
                        )}

                        {filteredResults.map((stock) => (
                        <tr key={stock.code} onClick={() => openDetailModal(stock)} className="hover:bg-slate-700/40 transition-colors cursor-pointer group">
                            <td className="px-6 py-4">
                            <div className="flex flex-col">
                                <span className={`font-bold group-hover:text-indigo-300 text-white`}>{stock.name}</span>
                                <div className="flex items-center gap-2">
                                    <span className={`text-[10px] font-mono text-slate-500`}>{stock.code}</span>
                                    {stock.industry && (
                                        <button 
                                            onClick={(e) => toggleSectorFilter(e, stock.industry)}
                                            className={`text-[10px] px-1 rounded transition-colors ${activeSector === stock.industry ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}
                                            title="点击只看该行业"
                                        >
                                            {stock.industry}
                                        </button>
                                    )}
                                </div>
                            </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                                <span className="font-mono font-bold text-slate-200">{stock.price.toFixed(2)}</span>
                            </td>
                            
                            {/* Consecutive Count Column */}
                            <td className="px-4 py-4 text-center">
                                {stock.consecutiveDays && stock.consecutiveDays > 1 ? (
                                    <span className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${stock.consecutiveDays >= 3 ? 'bg-amber-900/50 text-amber-300 border border-amber-700' : 'bg-slate-800 text-slate-400 border border-slate-700'}`}>
                                        {stock.consecutiveDays}天
                                    </span>
                                ) : <span className="text-slate-600 text-xs">-</span>}
                            </td>

                            {isBacktestView ? (
                                <>
                                    {/* NEW: Stage Column for Backtest View */}
                                    <td 
                                        className={`px-6 py-4 border-x border-slate-700/50 bg-slate-800/20 text-center cursor-pointer transition-colors ${activeStage === stock.stageText ? 'bg-amber-900/20' : 'hover:bg-slate-700/50'}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (stock.stageText) toggleStageFilter(stock.stageText);
                                        }}
                                        title="点击过滤该阶段特征"
                                    >
                                        {stock.stageText ? (
                                            <span className={`text-xs ${getStageColor(stock.stage)}`}>
                                                {stock.stageText}
                                            </span>
                                        ) : <span className="text-slate-600 text-[10px]">-</span>}
                                    </td>

                                    <td className="px-6 py-4 text-center">
                                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${getAdviceColor(stock.actionAdvice)}`}>{stock.actionAdvice}</span>
                                    </td>
                                    <td className="px-4 py-4 text-center"><span className={`font-mono font-bold ${getReturnColor(stock.backtest?.t1_return)}`}>{formatReturn(stock.backtest?.t1_return)}</span></td>
                                    <td className="px-4 py-4 text-center"><span className={`font-mono font-bold ${getReturnColor(stock.backtest?.t2_return)}`}>{formatReturn(stock.backtest?.t2_return)}</span></td>
                                    <td className="px-4 py-4 text-center"><span className={`font-mono font-bold ${getReturnColor(stock.backtest?.t3_return)}`}>{formatReturn(stock.backtest?.t3_return)}</span></td>
                                    <td className="px-4 py-4 text-center"><span className={`font-mono ${getReturnColor(stock.backtest?.t5_return)}`}>{formatReturn(stock.backtest?.t5_return)}</span></td>
                                    <td className="px-4 py-4 text-center font-mono text-xs">
                                        <div className="text-rose-400">H: +{stock.backtest?.max_return}%</div>
                                        <div className="text-emerald-400">L: {stock.backtest?.min_return}%</div>
                                    </td>
                                    <td className="px-4 py-4 text-center text-xs font-mono text-slate-300">
                                        {(stock.backtest?.days_to_result ?? 0) > 0 ? stock.backtest?.days_to_result : '-'}
                                    </td>
                                    {/* Static Result */}
                                    <td className="px-6 py-4 text-center">
                                        {stock.backtest?.outcome === 'WIN' && <span className="px-2 py-0.5 rounded bg-rose-900/50 text-rose-300 border border-rose-700 text-xs font-bold">止盈胜</span>}
                                        {stock.backtest?.outcome === 'LOSS' && <span className="px-2 py-0.5 rounded bg-emerald-900/50 text-emerald-300 border border-emerald-700 text-xs font-bold">止损负</span>}
                                        {stock.backtest?.outcome === 'TIE' && <span className="text-slate-500 text-xs">持有</span>}
                                        {stock.backtest?.outcome === 'PENDING' && <span className="text-slate-600 text-xs">-</span>}
                                    </td>
                                </>
                            ) : (
                                <>
                                    <td className="px-4 py-4 text-center font-mono">
                                        <div className={`text-xs ${stock.bias<-6?'text-emerald-400 font-bold':'text-slate-300'}`}>B:{stock.bias.toFixed(1)}%</div>
                                        <div className={`text-[10px] ${stock.volumeRatio>1.8?'text-rose-400':'text-slate-500'}`}>V:{stock.volumeRatio.toFixed(1)}x</div>
                                    </td>
                                    
                                    {/* STAGE COLUMN (Interactive) */}
                                    <td 
                                        className={`px-6 py-4 border-x border-slate-700/50 bg-slate-800/20 text-center cursor-pointer transition-colors ${activeStage === stock.stageText ? 'bg-amber-900/20' : 'hover:bg-slate-700/50'}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (stock.stageText) toggleStageFilter(stock.stageText);
                                        }}
                                        title="点击过滤该阶段特征"
                                    >
                                        <div className="flex flex-col items-center gap-1">
                                            {stock.stageText ? (
                                                <span className={`text-xs ${getStageColor(stock.stage)}`}>
                                                    {stock.stageText}
                                                </span>
                                            ) : <span className="text-slate-600 text-[10px]">-</span>}
                                        </div>
                                    </td>

                                    <td className="px-6 py-4">
                                        <div className="flex flex-wrap gap-1 justify-center">
                                            {stock.tags.map(t => (
                                                <span key={t} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700 text-slate-300 border border-slate-600">{t}</span>
                                            ))}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold border ${getAdviceColor(stock.actionAdvice)}`}>{stock.actionAdvice}</span>
                                    </td>
                                </>
                            )}
                        </tr>
                        ))}
                    </tbody>
                    </table>
                </div>
                )}
            </div>
        </div>
      </main>

      <DebugConsole 
        logs={logs} 
        isOpen={showDebug} 
        onToggle={() => setShowDebug(!showDebug)} 
        onClear={() => setLogs([])}
        stockList={allStocks} // Pass stock list for export
      />
      {/* Pass handleStockUpdate callback */}
      <StockDetailModal isOpen={detailModal.isOpen} stock={detailModal.stock} onClose={() => setDetailModal({isOpen:false, stock:null})} onStockUpdate={handleStockUpdate}/>
    </div>
  );
}

export default App;
