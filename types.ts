
export interface PredictionData {
  targetPrice: number;
  riskPrice: number; 
  targetPct: number;
  riskPct: number;
}

export interface SnapshotFeatures {
  atrRatio: number;
  distUpper: number; 
  distMa20: number;  
  volRatio: number;
  rsi: number;
  slope: number;
  bias: number;
}

export interface TacticalPlan {
    stopPrice: number;
    targetPrice: number;
    slAtrMult: number;
    tpAtrMult: number;
    stopLossPct: number; // e.g. -4.5%
    takeProfitPct: number; // e.g. +8.2%
}

export interface BacktestResult {
  t1_return: number | null; 
  t2_return: number | null;
  t3_return: number | null;
  t5_return: number | null;
  max_return: number; 
  min_return: number; 
  outcome: 'WIN' | 'LOSS' | 'TIE' | 'PENDING'; 
  final_close_return: number; 
  days_to_result: number; 
}

// v8.0 Optimization Types
export type StrategyType = 'DIVER' | 'PULLBACK_L' | 'PULLBACK_R' | 'BREAKOUT';

export interface StrategyCandidate {
    id: number;
    type: StrategyType;
    params: {
        description: string; // "RSI<20, Bias<-15"
        regimeFilter?: 'ALL' | 'BULL_ONLY' | 'BEAR_ONLY'; // v9.13
        [key: string]: any; // Raw param values
    };
    stats: {
        totalTrades: number;
        wins: number;
        losses: number;
        ties: number;
        winRate: number;
        totalReturn: number;
        avgReturn: number;
        profitFactor: number;
    };
}

export interface OptimizationResult {
    totalScanned: number;
    diverCandidates: StrategyCandidate[];
    pullbackLCandidates: StrategyCandidate[];
    pullbackRCandidates: StrategyCandidate[];
    breakoutCandidates: StrategyCandidate[];
}

// v9.29 Traceability
export interface DiagnosticData {
    triggerDate: string;
    
    // Pullback Traces
    impulseHigh?: { price: number; date: string; daysAgo: number };
    impulseLow?: { price: number; date: string; daysAgo: number };
    retraceRatio?: number;
    
    // Breakout Traces
    platformHigh?: { price: number; date: string; daysAgo: number }; // High19/High20
    squeezeDuration?: number;
    
    // Trend Traces
    ma60Trend?: 'UP' | 'DOWN' | 'FLAT';
}

// v9.39 New: Consecutive Signal Data with Full Technical Context
export interface DailySignalSnapshot {
    date: string;
    // Price & K-Line
    open: number;
    high: number;
    low: number;
    close: number;
    changePct: number;
    // Volume
    volRatio: number;
    // Moving Averages
    ma5: number;
    ma10: number;
    ma20: number;
    ma60: number;
    // Indicators
    rsi: number;       // RSI(6)
    bias: number;      // Bias(24)
    cci: number;       // CCI(14)
    atr: number;       // ATR(14)
    kdj_k: number;
    kdj_d: number;
    kdj_j: number;
    macd_hist: number; // MACD(12,26,9) Hist
    // Strategy
    advice: string;
}

// v10.2: For AI Context - Recent Daily Candle Data (Expanded)
export interface DailyCandle {
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    changePct: number;
    amplitude: number; // New: (High-Low)/PrevClose
    volRatio: number;
    ma5: number;
    ma10: number;
    ma20: number;
    ma60: number;
    rsi: number;
    kdj_j: number;
    macd_hist: number;
    bias: number;
    bandWidth: number; // New: Bollinger Band Width
    
    // v10.7 Expanded History
    turnover: number;   // 换手率
    kdj_k: number;      // KDJ.K
    kdj_d: number;      // KDJ.D
    obv: number;        // OBV能量潮
    atr: number;        // ATR波动率
    bollDev: number;    // 布林偏离度 (Percent B)
}

// v10.3: Weekly Features for Multi-Timeframe Analysis
export interface WeeklyFeatures {
    trend: 'UP' | 'DOWN' | 'FLAT';
    ma20Slope: number;
    rsi: number;
    kdj_j: number;
    close: number;
}

// v10.7 Market Board Status (The 5 Anchors)
export interface MarketBoardStatus {
    shVolRatio: number;          // 上证指数 (000001) - For SH60
    szComponentVolRatio: number; // 深证成指 (399001) - For SZ00
    chiNextVolRatio: number;     // 创业板指 (399006) - For SZ30
    star50VolRatio: number;      // 科创综指 (000680) - For SH68 (User Request)
    beijingVolRatio: number;     // 北证50 (899050)   - For BJ
}

// v10.1.2 Stage Definitions
export type StockStage = 
    | 'EARLY' | 'MID' | 'LATE'  // General
    | 'SUPPORT' | 'TURN_UP' | 'SECOND_WAVE' // Pullback specific
    | 'LEFT_DIVE' | 'BOTTOM_STOP' | 'RIGHT_CONFIRM'; // Diver specific

export interface StockResult {
  code: string;
  name: string;
  // OHLC & Volume
  price: number; // Close
  open: number;
  high: number; // New v9.40
  low: number;  // New v9.40
  volume: number; // New v9.40
  changePct: number; 
  
  // Moving Averages (New v9.40)
  ma5: number;
  ma10: number;
  ma20: number; // Also bollMid
  ma30: number;
  ma60: number;

  bollUpper: number;
  bollMid: number;
  bollLower: number;
  
  // Indicators
  rsi: number;
  kdj_k: number;
  kdj_d: number;
  kdj_j: number;
  bias: number; 
  cci: number; 
  atr: number; 
  macd_dif: number;
  macd_dea: number;
  macd_hist: number;
  
  shadowPct: number; 
  deviationPct: number; 
  slope: number; 
  lowerBandSlope: number; 
  volumeRatio: number; 
  
  tags: string[]; 
  actionAdvice: string; 
  adviceReason: string; 
  industry: string;
  
  rScore?: number;
  prediction?: PredictionData;
  features?: SnapshotFeatures;
  tactical?: TacticalPlan; // v9.13
  diagnostic?: DiagnosticData; // v9.29 New
  scanDate?: string; 
  dayOfWeek?: number; 
  strategyType?: StrategyType; 
  backtest?: BacktestResult;
  dataSource?: 'MEM' | 'NET'; // v9.16 Tracking
  
  // v9.39 New Fields
  consecutiveDays?: number;
  consecutiveDetail?: DailySignalSnapshot[];
  
  // v10.1.2 New Fields
  stage?: StockStage;
  stageText?: string; // Human readable stage
  
  // v10.1.3 Volume Projection
  projectedVolume?: number; // Estimated full-day volume if during trading hours

  // v10.2 New: Recent history for AI context
  recentCandles?: DailyCandle[];
  weeklyFeatures?: WeeklyFeatures; // v10.3 New

  // v10.4 Turnover Rate (Calculated from Flow Shares)
  turnoverRate?: number;
  flowShares?: number; // v10.4 Added for detailed data passing

  // v10.5 OBV (Smart Money)
  obv?: number;
  obvSlope?: number;
  obvTrend?: 'UP' | 'DOWN'; // Relative to OBV MA20

  // v10.7 RVR (Relative Volume)
  boardName?: string;       // e.g. "创业板指"
  boardVolRatio?: number;   // e.g. 1.45
  relativeVolRatio?: number;// e.g. 0.45
}

export interface ScanStats {
  totalScanned: number;
  validScanned: number;
  foundCount: number;
  progress: number; // 0-100
  isScanning: boolean;
  isFetchingList: boolean;
  totalMarketSize: number; 
  statusMessage: string;
  cacheSize?: number; // New in v9.10
  realUpCount?: number; // v9.31 Real Stats
  realDownCount?: number; // v9.31 Real Stats
}

export interface LogEntry {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'warning';
}

export type FilterType = 'ALL' | 'DIVER' | 'PULLBACK_L' | 'PULLBACK_R' | 'BREAKOUT';

export interface ScanConfig {
  scanMainBoard: boolean; 
  scanChiNext: boolean;   
  scanStar: boolean;      
  excludeST: boolean;
  excludeLowVol: boolean; 
  minPrice: number;       
  enableDiver: boolean;   
  enablePullbackL: boolean;
  enablePullbackR: boolean;
  enableBreakout: boolean;
}

// v9.39 View Filters (Display Only)
export interface ViewFilter {
    showMainBoard: boolean;
    showChiNext: boolean;
    showStar: boolean;
}

export enum TrendStatus {
  FALLING_KNIFE = 'FALLING_KNIFE',
  BULL_PULLBACK = 'BULL_PULLBACK',
  OSCILLATION = 'OSCILLATION'
}

export enum VolumeStatus {
  PANIC = 'PANIC',
  NORMAL = 'NORMAL'
}

export interface IndexData {
  code: string;
  name: string;
  current: number;
  changePct: number;
  ma20: number;
  rsi: number;
  volume: number;
  isAboveMa20: boolean;
  pattern: string; 
  bias: number;
  macd_hist?: number; 
  regime?: 'BULL' | 'BEAR' | 'SHOCK'; 
}

export type MarketWeather = 'SUNNY' | 'CLOUDY' | 'RAINY' | 'THUNDER';

// v9.38 Dual Track Update
export interface MarketStatus {
  sh: IndexData; 
  sz: IndexData; 
  kc: IndexData; // v10.3 New: STAR Market (KeChuang)
  boardStatus?: MarketBoardStatus; // v10.7 New: Full 5-Index Status
  weather: MarketWeather;
  
  // Dual Temperatures
  shTemp: number; // Shanghai (Value) Temp
  szTemp: number; // Shenzhen (Growth) Temp
  
  // Dual Strategies
  shStrategy: string; // Recommendation for Main Board
  szStrategy: string; // Recommendation for ChiNext/Tech

  // Legacy (Keep for compatibility if needed, or mapped to AVG)
  temperature: number; 
  suggestion: {
    position: string;   
    action: string;     
    riskTip: string;    
    primaryStrategy: string; // v10.1.2 NEW: Explicit strategy recommendation
  };
  sentiment: number; 
  upCount: number; // Real from Exchange
  downCount: number; // Real from Exchange
  flatCount: number; // Real from Exchange
  styleSpread: number; // SH Change - SZ Change
  isRealStats?: boolean; // v9.31 Flag
  loading: boolean;
}

// v9.38 Sector Data
export interface SectorInfo {
    name: string;
    changePct: number;
    leadStockName: string;
    leadStockChange: number;
    marketFlow?: number; // Optional: Net Inflow
}

export interface AiAnalysisState {
  isOpen: boolean;
  stock: StockResult | null;
  content: string;
  isLoading: boolean;
}

export interface SimpleStock {
  code: string;
  name: string;
  industry?: string; // e.g. "半导体"
  area?: string;     // e.g. "上海"
  marketCap?: number; // Total Market Cap (dynamic)
  flowShares?: number; // v10.4 New: Floating Shares (for Turnover calculation)
}

// --- v10.0 Architecture Interfaces ---

export interface AlgoConfig {
    diver: {
        pierceFactor: number;
        rsiMax: number;
        biasMax: number;
        tpAtr: number;
        slAtr: number;
        maxTurnover?: number; 
        panicRVR?: number; // v10.8 New: RVR Threshold for Panic
        stableRVR?: number; // v10.8 New: RVR Threshold for Stable
    };
    pullbackL: {
        impulseDays: number;
        impulseMin: number;
        retraceMax: number;
        volMax: number;
        slopeMin: number;
        tpAtr: number;
        slAtr: number;
        minTurnover?: number; 
        maxRVR?: number; // v10.8 New: Max RVR allowed (Quiet)
    };
    pullbackR: {
        impulseDays: number;
        impulseMin: number;
        retraceMax: number;
        volMin: number;
        slopeMin: number;
        tpAtr: number;
        slAtr: number;
        minTurnover?: number; 
        minRVR?: number;
    };
    breakout: {
        squeezeDays: number;
        squeezeTh: number;
        expandRate: number;
        volMin: number;
        volMinTrackB: number;
        volMaxTrackB: number;
        rsiMin: number;
        tpAtr: number;
        slAtr: number;
        minTurnover?: number; 
        maxTurnover?: number; 
        minRVR?: number; // v10.8 New: Min RVR required (Strong)
    };
}

export interface MarketContext {
    opens: number[];
    highs: number[];
    lows: number[];
    closes: number[];
    vols: number[];
    
    // Indicators
    sma5: number[];
    sma10: number[];
    sma20: number[];
    sma30: number[];
    sma60: number[];
    std20: number[];
    
    rsiArr: number[];
    cciArr: number[];
    atrArr: number[];
    ma5Vol: number[];
    
    // v10.4 New
    turnoverRates: number[]; 

    // v10.5 OBV
    obvArr: number[];
    maObvArr: number[];

    // v10.7 RVR
    relativeVolRatio?: number; // Passed into context for strategy use

    macd: {
        dif: number[];
        dea: number[];
        hist: number[];
    };
    kdj: {
        k: number[];
        d: number[];
        j: number[];
    };

    // Environment
    marketRegime: 'BULL' | 'BEAR' | 'SHOCK';
    indexChangePct: number;
}

export interface SignalResult {
    type: StrategyType;
    advice: string;
    score: number;
    reason: string;
    stage?: StockStage;
    stageText?: string;
}

export interface Strategy {
    id: string;
    version: string;
    name: string;
    description: string;
    
    // Core analysis function
    analyze(idx: number, context: MarketContext, isConsecutiveCheck?: boolean): SignalResult | null;
    
    // Get the configuration used
    getConfig(): AlgoConfig;
}
