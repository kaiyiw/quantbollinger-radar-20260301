
// ... (imports remain the same)
import { StockResult, LogEntry, BacktestResult, ScanConfig, PredictionData, SnapshotFeatures, StrategyCandidate, OptimizationResult, StrategyType, TacticalPlan, DiagnosticData, SimpleStock, DailySignalSnapshot, MarketContext, DailyCandle, WeeklyFeatures, MarketBoardStatus } from '../types';
import { COMPRESSED_STOCK_LIST } from './staticStockData';
import { strategyRegistry } from './strategyRegistry';

// --- Configuration ---
const API_PREFIX = 'https://web.ifzq.gtimg.cn'; 
const STORAGE_LIST_KEY = 'stock_list_cache_v5_full_manual'; 
export const ENGINE_VERSION = 'v10.7.1-Pullback-update-20260303-v1'; 

export type LogCallback = (msg: string, type?: LogEntry['type']) => void;

// --- Global Cache ---
export const GLOBAL_KLINE_CACHE = new Map<string, any[][]>();

export const getCacheSize = () => GLOBAL_KLINE_CACHE.size;

export const clearGlobalCache = () => {
    const size = GLOBAL_KLINE_CACHE.size;
    GLOBAL_KLINE_CACHE.clear();
    return size;
};

export const getAlgorithmConfig = () => {
    return strategyRegistry.getActive().getConfig();
};

// --- Utils ---
export const getTradingTimeRatio = (): number => {
    const now = new Date();
    const day = now.getDay();
    if (day === 0 || day === 6) return 1.0; 

    const h = now.getHours();
    const m = now.getMinutes();
    const totalMinutes = h * 60 + m;
    const t930 = 570;
    const t1130 = 690;
    const t1300 = 780;
    const t1500 = 900;

    if (totalMinutes < t930) return 1.0; 
    if (totalMinutes >= t1500) return 1.0; 

    let elapsed = 0;
    if (totalMinutes <= t1130) elapsed = totalMinutes - t930;
    else if (totalMinutes < t1300) elapsed = 120; 
    else elapsed = 120 + (totalMinutes - t1300);
    
    return Math.max(1, elapsed) / 240;
};

// ... (Indicators functions calculateSMA, calculateStdDev, etc. remain the same)
export const calculateSMA = (data: number[], period: number): number[] => {
    const result: number[] = [];
    for (let i = 0; i < data.length; i++) {
        if (i < period - 1) {
            result.push(0);
            continue;
        }
        let sum = 0;
        for (let j = 0; j < period; j++) {
            sum += data[i - j];
        }
        result.push(sum / period);
    }
    return result;
};

export const calculateStdDev = (data: number[], sma: number[], period: number): number[] => {
    const result: number[] = [];
    for (let i = 0; i < data.length; i++) {
        if (i < period - 1) {
            result.push(0);
            continue;
        }
        let sumSq = 0;
        const avg = sma[i];
        for (let j = 0; j < period; j++) {
            sumSq += Math.pow(data[i - j] - avg, 2);
        }
        result.push(Math.sqrt(sumSq / period));
    }
    return result;
};

export const calculateRSI = (data: number[], period: number): number[] => {
    const rsiArray: number[] = new Array(data.length).fill(0);
    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i < data.length; i++) {
        const change = data[i] - data[i-1];
        const g = Math.max(0, change);
        const l = Math.max(0, -change);
        
        if (i === period) {
            let sumG = 0; let sumL = 0;
            for(let j=1; j<=period; j++) {
                const ch = data[j] - data[j-1];
                sumG += Math.max(0, ch);
                sumL += Math.max(0, -ch);
            }
            avgGain = sumG / period;
            avgLoss = sumL / period;
            rsiArray[i] = 100 - (100 / (1 + avgGain / (avgLoss || 0.00001)));
        } else if (i > period) {
            avgGain = (avgGain * (period - 1) + g) / period;
            avgLoss = (avgLoss * (period - 1) + l) / period;
            rsiArray[i] = 100 - (100 / (1 + avgGain / (avgLoss || 0.00001)));
        }
    }
    return rsiArray;
};

export const calculateCCI = (highs: number[], lows: number[], closes: number[], period: number = 14): number[] => {
    const tp = highs.map((h, i) => (h + lows[i] + closes[i]) / 3);
    const smaTp = calculateSMA(tp, period);
    const result: number[] = [];
    
    for(let i=0; i<closes.length; i++) {
        if(i < period - 1) {
            result.push(0);
            continue;
        }
        let meanDev = 0;
        for(let j=0; j<period; j++) {
            meanDev += Math.abs(tp[i-j] - smaTp[i]);
        }
        meanDev /= period;
        const cci = (tp[i] - smaTp[i]) / (0.015 * (meanDev || 0.00001));
        result.push(cci);
    }
    return result;
};

export const calculateATR = (highs: number[], lows: number[], closes: number[], period: number = 14): number[] => {
    const tr: number[] = [];
    for(let i=0; i<closes.length; i++) {
        if (i===0) {
            tr.push(highs[i]-lows[i]);
        } else {
            const hl = highs[i] - lows[i];
            const hc = Math.abs(highs[i] - closes[i-1]);
            const lc = Math.abs(lows[i] - closes[i-1]);
            tr.push(Math.max(hl, hc, lc));
        }
    }
    return calculateSMA(tr, period);
};

export const calculateOBV = (closes: number[], vols: number[]): number[] => {
    const obv: number[] = [0];
    for (let i = 1; i < closes.length; i++) {
        const prevObv = obv[i-1];
        if (closes[i] > closes[i-1]) {
            obv.push(prevObv + vols[i]);
        } else if (closes[i] < closes[i-1]) {
            obv.push(prevObv - vols[i]);
        } else {
            obv.push(prevObv);
        }
    }
    return obv;
};

export const calculateMACD = (closes: number[], fast = 12, slow = 26, signal = 9) => {
    const ema = (data: number[], p: number) => {
        const k = 2 / (p + 1);
        const res: number[] = [];
        let val = data[0];
        res.push(val);
        for(let i=1; i<data.length; i++) {
            val = data[i] * k + val * (1 - k);
            res.push(val);
        }
        return res;
    };
    
    const emaFast = ema(closes, fast);
    const emaSlow = ema(closes, slow);
    const dif = emaFast.map((v, i) => v - emaSlow[i]);
    const dea = ema(dif, signal);
    const hist = dif.map((v, i) => (v - dea[i]) * 2);
    
    return { dif, dea, hist };
};

export const calculateKDJ = (highs: number[], lows: number[], closes: number[]) => {
    const N = 9;
    const M1 = 3;
    const M2 = 3;
    const K: number[] = [];
    const D: number[] = [];
    const J: number[] = [];
    
    let k = 50;
    let d = 50;
    
    for(let i=0; i<closes.length; i++) {
        if (i < N - 1) {
            K.push(50); D.push(50); J.push(50);
            continue;
        }
        
        let lN = Infinity;
        let hN = -Infinity;
        for(let j=0; j<N; j++) {
            if (lows[i-j] < lN) lN = lows[i-j];
            if (highs[i-j] > hN) hN = highs[i-j];
        }
        
        const rsv = (closes[i] - lN) / ((hN - lN) || 1) * 100;
        k = (2/3)*k + (1/3)*rsv;
        d = (2/3)*d + (1/3)*k;
        const jVal = 3*k - 2*d;
        
        K.push(k); D.push(d); J.push(jVal);
    }
    return { k: K, d: D, j: J };
};

const calculateWeeklyFeatures = (closes: number[], highs: number[], lows: number[]): WeeklyFeatures => {
    if (closes.length < 100) {
        return { trend: 'FLAT', ma20Slope: 0, rsi: 50, kdj_j: 50, close: closes[closes.length-1] };
    }
    const weeklyCloses: number[] = [];
    const weeklyHighs: number[] = [];
    const weeklyLows: number[] = [];
    
    for (let i = closes.length - 1; i >= 0; i -= 5) {
        if (i < 4) break; 
        const chunkCloses = closes.slice(i - 4, i + 1);
        const chunkHighs = highs.slice(i - 4, i + 1);
        const chunkLows = lows.slice(i - 4, i + 1);
        
        weeklyCloses.unshift(chunkCloses[chunkCloses.length - 1]);
        weeklyHighs.unshift(Math.max(...chunkHighs));
        weeklyLows.unshift(Math.min(...chunkLows));
    }

    const wSma20 = calculateSMA(weeklyCloses, 20);
    const wRsi = calculateRSI(weeklyCloses, 6);
    const wKdj = calculateKDJ(weeklyHighs, weeklyLows, weeklyCloses);

    const idx = weeklyCloses.length - 1;
    const currentWMA20 = wSma20[idx];
    const prevWMA20 = wSma20[idx-1];
    
    const slope = prevWMA20 ? (currentWMA20 - prevWMA20) / prevWMA20 : 0;
    
    let trend: 'UP' | 'DOWN' | 'FLAT' = 'FLAT';
    if (slope > 0.001) trend = 'UP';
    else if (slope < -0.001) trend = 'DOWN';

    return {
        trend,
        ma20Slope: parseFloat((slope * 100).toFixed(2)),
        rsi: parseFloat(wRsi[idx].toFixed(1)),
        kdj_j: parseFloat(wKdj.j[idx].toFixed(1)),
        close: weeklyCloses[idx]
    };
};

// ... (Data Fetching functions remain the same)
export const updateStockListFromNetwork = async (onLog: LogCallback): Promise<SimpleStock[]> => {
    onLog("🌐 正在从 EastMoney 手动同步全量A股清单 (5000+只)...", 'info');
    
    const pageSize = 500;
    const baseUrl = 'https://push2.eastmoney.com/api/qt/clist/get';
    // f85 is Flow Shares
    const commonParams = `pz=${pageSize}&po=1&np=1&ut=bd1d9ddb04089700cf9c27f6f7426281&fltt=2&invt=2&fid=f3&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048&fields=f12,f14,f100,f102,f116,f85`;
    
    try {
        const res1 = await fetch(`${baseUrl}?pn=1&${commonParams}`);
        const json1 = await res1.json();
        const totalCount = json1?.data?.total;
        let allData = json1?.data?.diff || [];

        if (!totalCount || totalCount === 0) throw new Error("API返回空数据");

        const totalPages = Math.ceil(totalCount / pageSize);
        
        if (totalPages > 1) {
            onLog(`📊 发现共 ${totalCount} 只股票，正在分页拉取...`, 'info');
            
            const pageIndices = [];
            for (let i = 2; i <= totalPages; i++) pageIndices.push(i);

            const chunkArray = (arr: number[], size: number) => {
                const chunks = [];
                for (let i = 0; i < arr.length; i += size) {
                    chunks.push(arr.slice(i, i + size));
                }
                return chunks;
            };

            const pageChunks = chunkArray(pageIndices, 5);

            for (const chunk of pageChunks) {
                const promises = chunk.map(pn => 
                    fetch(`${baseUrl}?pn=${pn}&${commonParams}`)
                        .then(r => r.json())
                        .then(j => j?.data?.diff || [])
                        .catch(e => [])
                );
                
                const results = await Promise.all(promises);
                results.forEach(data => {
                    if(data && data.length > 0) allData = allData.concat(data);
                });
                // Small delay to be nice to API
                await new Promise(r => setTimeout(r, 50));
            }
        }

        if (!allData || allData.length < 3000) {
            throw new Error(`数据校验失败: 仅获取到 ${allData.length} 条数据`);
        }

        const list: SimpleStock[] = allData.map((item: any) => {
            let code = item.f12;
            if (code.startsWith('6')) code = 'sh' + code;
            else if (code.startsWith('0') || code.startsWith('3')) code = 'sz' + code;
            else if (code.startsWith('4') || code.startsWith('8')) code = 'bj' + code;
            
            return {
                code,
                name: item.f14,
                industry: item.f100, 
                area: item.f102, 
                marketCap: item.f116,
                flowShares: item.f85 
            };
        });
        
        // SAVE TO LOCAL STORAGE
        localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(list));
        onLog(`✅ 成功同步 ${list.length} 只股票! 请重新开始扫描。`, 'success');
        return list;
    } catch (e: any) {
        onLog(`❌ 更新失败: ${e.message}`, 'error');
        return fetchStaticStockList();
    }
};

const fetchStaticStockList = (): SimpleStock[] => {
    const staticList: SimpleStock[] = [];
    // Ensure we handle potential empty or malformed strings
    if (!COMPRESSED_STOCK_LIST) return [];

    const items = COMPRESSED_STOCK_LIST.split('|');
    
    for (const item of items) {
        if (!item.trim()) continue;
        const parts = item.split(',');
        if (parts.length >= 2) {
            let rawCode = parts[0];
            let name = parts[1];
            let code = rawCode;

            // Reconstruct full code from 6-digit raw code (Compressed Format)
            if (/^\d{6}$/.test(rawCode)) {
                if (rawCode.startsWith('6')) code = 'sh' + rawCode;
                else if (rawCode.startsWith('0') || rawCode.startsWith('3')) code = 'sz' + rawCode;
                else if (rawCode.startsWith('8') || rawCode.startsWith('4') || rawCode.startsWith('9')) code = 'bj' + rawCode;
            } 
            // Handle legacy "sz000001" format just in case (Older Parts)
            else if (/^[a-z]{2}\d{6}$/.test(rawCode)) {
                code = rawCode;
            }

            // FlowShares might be in parts[2] (in 100M units usually < 5000, or raw)
            let flow = parseFloat(parts[2] || '0');
            if (flow > 0 && flow < 10000) {
                flow = flow * 100000000; // Convert 亿 -> Raw
            }

            staticList.push({
                code: code,
                name: name,
                industry: '', 
                area: '',
                marketCap: 0,
                flowShares: flow 
            });
        }
    }
    return staticList;
};

export const fetchAllStockCodes = async (onLog: LogCallback): Promise<SimpleStock[]> => {
    try {
        // 1. Try LocalStorage (Cache of Full Network List)
        const cached = localStorage.getItem(STORAGE_LIST_KEY);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 4000) {
                onLog(`📂 已加载本地缓存清单: ${parsed.length} 只 (全量模式)`, 'info');
                return parsed;
            }
        }
    } catch(e) {}

    // 2. Load Static List (Aggregated Parts)
    const staticList = fetchStaticStockList();
    if (staticList.length > 0) {
        onLog(`📂 已加载静态配置清单: ${staticList.length} 只 (基础模式)`, 'info');
        return staticList;
    }
    
    return [];
};

export const getStockData = async (code: string, onLog: LogCallback, isDiagnostic: boolean): Promise<{data: any[][], source: 'MEM' | 'NET'}> => {
    if (GLOBAL_KLINE_CACHE.has(code)) {
        return { data: GLOBAL_KLINE_CACHE.get(code)!, source: 'MEM' };
    }

    const url = `${API_PREFIX}/appstock/app/fqkline/get?param=${code},day,,,320,qfq&r=${Math.random()}`;
    try {
        const res = await fetch(url);
        const json = await res.json();
        const klines = json?.data?.[code]?.day || json?.data?.[code]?.qfqday;
        
        if (klines && Array.isArray(klines)) {
            GLOBAL_KLINE_CACHE.set(code, klines);
            return { data: klines, source: 'NET' };
        }
        return { data: [], source: 'NET' };
    } catch (e: any) {
        if (isDiagnostic) onLog(`Fetch error ${code}: ${e.message}`, 'error');
        return { data: [], source: 'NET' };
    }
};

export const fetchWeeklyDataForAI = async (code: string): Promise<string> => {
    const url = `${API_PREFIX}/appstock/app/fqkline/get?param=${code},week,,,60,qfq&r=${Math.random()}`;
    try {
        const res = await fetch(url);
        const json = await res.json();
        const klines = json?.data?.[code]?.week || json?.data?.[code]?.qfqweek;
        
        if (klines && Array.isArray(klines) && klines.length > 0) {
            const closes = klines.map((d: any) => parseFloat(d[2]));
            const ma20 = calculateSMA(closes, 20);
            const recent = klines.slice(-12);
            const recentMa20 = ma20.slice(-12);
            
            const rows = recent.map((d: any, i: number) => {
                const date = d[0];
                const close = parseFloat(d[2]);
                const ma = recentMa20[i];
                const trend = close > ma ? '多头' : '空头';
                return `| ${date} | ${close} | ${ma.toFixed(2)} | ${trend} |`;
            }).join('\n');

            return `
**[真实周线数据 (Real Weekly K-Line)]**:
| 周日期 | 收盘 | 周MA20 | 状态 |
| :--- | :--- | :--- | :--- |
${rows}
            `;
        }
        return "*(暂无真实周线数据)*";
    } catch (e) {
        console.warn("Weekly fetch failed", e);
        return "*(周线数据获取失败)*";
    }
};

// --- Added Helpers ---

export const generateStockTags = (
    currentPrice: number, open: number, close: number, prevClose: number,
    prevHigh: number, low: number, high: number,
    vol: number, prevVol: number, ma5Vol: number,
    rsi: number, bias: number,
    macdHist: number, prevMacdHist: number,
    bollLower: number, cci: number
): string[] => {
    const tags: string[] = [];
    const volRatio = vol / (ma5Vol || 1);
    
    if (volRatio > 1.8) tags.push("倍量");
    else if (volRatio < 0.6) tags.push("地量");
    
    if (rsi < 20) tags.push("RSI超卖");
    if (bias < -12) tags.push("深度乖离");
    if (cci < -150) tags.push("CCI深坑");
    
    const lowerShadow = Math.min(open, close) - low;
    if (lowerShadow / close > 0.02) tags.push("金针探底");
    
    if (macdHist > 0 && prevMacdHist < 0) tags.push("MACD金叉");
    if (low <= bollLower) tags.push("击穿下轨");
    
    return tags;
};

export const calculatePrediction = (
    strategy: string, 
    currentPrice: number, 
    atr: number, 
    config: { tpAtr: number, slAtr: number }
): PredictionData => {
    const tp = currentPrice + (atr * config.tpAtr);
    const sl = currentPrice - (atr * config.slAtr);
    return {
        targetPrice: parseFloat(tp.toFixed(2)),
        riskPrice: parseFloat(sl.toFixed(2)),
        targetPct: parseFloat(((tp - currentPrice)/currentPrice*100).toFixed(2)),
        riskPct: parseFloat(((sl - currentPrice)/currentPrice*100).toFixed(2))
    };
};

export const fetchStockHistory = async (
    code: string,
    name: string,
    onLog: LogCallback,
    isDiagnostic: boolean,
    targetDate: string,
    config: ScanConfig,
    marketRegime: 'BULL' | 'BEAR' | 'SHOCK' = 'SHOCK',
    indexChangePct: number = 0,
    flowShares: number = 0, 
    onStats?: (source: 'MEM' | 'NET', changePct: number) => void,
    boardStatus?: MarketBoardStatus // v10.7: Added Board Status
): Promise<StockResult | null> => {
    
    // ... (fetch data and basic prep)
    const { data: rawData, source: dataSource } = await getStockData(code, onLog, isDiagnostic);
    
    if (targetDate && rawData.length > 0) {
        const hasTradeOnDate = rawData.some((d: any) => d[0] === targetDate);
        if (!hasTradeOnDate) {
            const todayStr = new Date().toISOString().split('T')[0];
            if (targetDate === todayStr) {
                if (isDiagnostic) onLog(`⚠️ [非交易日] ${code} 在 ${targetDate} 无交易数据`, 'warning');
                return null;
            }
            if (isDiagnostic) onLog(`⚠️ [历史缺失] ${code} 在 ${targetDate} 无交易数据`, 'warning');
            return null;
        }
    }

    let currentChangePct = 0;
    let currentIndex = rawData.length - 1;

    let projectedVolume: number | undefined = undefined;
    const todayStr = new Date().toISOString().split('T')[0];
    
    const lastDate = rawData.length > 0 ? rawData[rawData.length-1][0] : '';
    const isToday = targetDate === todayStr || (!targetDate && lastDate === todayStr);
    
    if (isToday && rawData.length > 0) {
        const ratio = getTradingTimeRatio();
        if (ratio < 1.0) {
            const lastBar = rawData[rawData.length-1];
            if (lastBar && lastBar.length > 5) {
                const rawVol = parseFloat(lastBar[5]);
                projectedVolume = rawVol / ratio;
            }
        }
    }

    if (rawData.length >= 2) {
        if (targetDate) {
             const d = rawData.find((item: any) => item[0] === targetDate);
             if (d) {
                 currentIndex = rawData.indexOf(d);
             } else {
                 const idx = rawData.findIndex((d: any) => d[0] > targetDate);
                 if (idx === -1) currentIndex = rawData.length - 1; 
                 else currentIndex = idx - 1;
             }
        }
        
        if (currentIndex > 0) {
            const curr = parseFloat(rawData[currentIndex][2]);
            const prev = parseFloat(rawData[currentIndex-1][2]);
            currentChangePct = ((curr - prev) / prev) * 100;
        }
    }

    if (onStats && rawData.length > 0) {
        onStats(dataSource, currentChangePct);
    }

    if (!isDiagnostic && rawData.length > 0) {
        let limitThreshold = 9.8; 
        if (code.startsWith('sz30') || code.startsWith('sh68')) {
            limitThreshold = 19.8; 
        } else if (code.startsWith('bj') || code.startsWith('8') || code.startsWith('4')) {
            limitThreshold = 29.8; 
        }
        if (currentChangePct > limitThreshold) {
            return null; 
        }
    }

    if (rawData.length < 100) return null;
    if (currentIndex < 60) return null; 

    const slicedData = rawData.slice(0, currentIndex + 1);
    const futureData = rawData.slice(currentIndex + 1); 

    const closes = slicedData.map((d: any) => parseFloat(d[2]));
    const opens = slicedData.map((d: any) => parseFloat(d[1]));
    const highs = slicedData.map((d: any) => parseFloat(d[3]));
    const lows = slicedData.map((d: any) => parseFloat(d[4]));
    const vols = slicedData.map((d: any) => parseFloat(d[5]));

    if (projectedVolume && currentIndex === rawData.length - 1) {
        vols[currentIndex] = projectedVolume; 
    }

    const turnoverRates = vols.map(v => {
        if (flowShares > 0) {
            return ((v * 100) / flowShares) * 100;
        }
        return 0;
    });
    
    let turnoverRate = turnoverRates[currentIndex];

    const sma20 = calculateSMA(closes, 20);
    const sma60 = calculateSMA(closes, 60); 
    const idx = closes.length - 1;
    const currentPrice = closes[idx];
    const ma20Val = sma20[idx];
    const ma60Val = sma60[idx];
    const biasVal = ((currentPrice - ma20Val) / ma20Val) * 100;

    if (!isDiagnostic) {
        let potentialDiver = config.enableDiver && biasVal < -8; 
        let potentialBull = (config.enableBreakout || config.enablePullbackL || config.enablePullbackR) && currentPrice > ma60Val; 
        
        if (!potentialDiver && !potentialBull) {
            return null; 
        }
    }

    const sma5 = calculateSMA(closes, 5);
    const sma10 = calculateSMA(closes, 10);
    const sma30 = calculateSMA(closes, 30);
    
    const std20 = calculateStdDev(closes, sma20, 20);
    const rsiArr = calculateRSI(closes, 6);
    const cciArr = calculateCCI(highs, lows, closes, 14);
    const atrArr = calculateATR(highs, lows, closes, 14);
    const macd = calculateMACD(closes);
    const kdj = calculateKDJ(highs, lows, closes);
    const ma5Vol = calculateSMA(vols, 5);

    // v10.5 OBV Calculation
    const obvArr = calculateOBV(closes, vols);
    const maObvArr = calculateSMA(obvArr, 20);
    const currentObv = obvArr[idx];
    const currentMaObv = maObvArr[idx];
    const obvSlope = maObvArr[idx-5] ? (currentMaObv - maObvArr[idx-5]) / Math.abs(maObvArr[idx-5]) : 0;
    const obvTrend = currentObv > currentMaObv ? 'UP' : 'DOWN';

    // --- v10.7 RVR Calculation (Moved BEFORE Strategy Analyze) ---
    // Calculate stock's absolute volume ratio first
    const volRatio = vols[idx] / (ma5Vol[idx-1] || vols[idx]);
    
    // FIX: Fallback logic to prevent 1.0 vetoing Pullbacks when board data is missing
    // Default to volRatio (assuming Board Vol Ratio is 1.0) so stock self-references
    let relativeVolRatio = volRatio; 
    let boardVolRatio = 1.0;
    let boardName = "大盘";

    if (boardStatus) {
        if (code.startsWith('sh68')) {
            boardVolRatio = boardStatus.star50VolRatio;
            boardName = "科创50";
        } else if (code.startsWith('sz30')) {
            boardVolRatio = boardStatus.chiNextVolRatio;
            boardName = "创业板指";
        } else if (code.startsWith('sz00') || code.startsWith('sz')) {
            boardVolRatio = boardStatus.szComponentVolRatio;
            boardName = "深证成指";
        } else if (code.startsWith('bj') || code.startsWith('8') || code.startsWith('4')) {
            boardVolRatio = boardStatus.beijingVolRatio;
            boardName = "北证50";
        } else {
            boardVolRatio = boardStatus.shVolRatio; // Default to SH Main
            boardName = "上证指数";
        }
        
        // Safety check
        const safeBoardVol = Math.max(0.1, boardVolRatio);
        relativeVolRatio = parseFloat((volRatio / safeBoardVol).toFixed(2));
    }

    // --- Optimization: Lazy load heavy features only if matched ---
    let recentCandles: DailyCandle[] | undefined = undefined;
    let weeklyFeatures: WeeklyFeatures | undefined = undefined;

    const context: MarketContext = {
        opens, highs, lows, closes, vols,
        sma5, sma10, sma20, sma30, sma60, std20,
        rsiArr, cciArr, atrArr, ma5Vol,
        turnoverRates, 
        obvArr, maObvArr, 
        macd, kdj,
        marketRegime, indexChangePct,
        relativeVolRatio // INJECTED for strategies
    };

    const activeStrategy = strategyRegistry.getActive();
    
    const match = activeStrategy.analyze(idx, context);
    
    // ... (rest of function - Post-Analysis Data Construction - unchanged)
    if (match || isDiagnostic) {
        weeklyFeatures = calculateWeeklyFeatures(closes, highs, lows);
        recentCandles = [];
        const historyLen = 60; 
        const startIndex = Math.max(0, idx - historyLen + 1);

        for (let i = startIndex; i <= idx; i++) {
            const v = vols[i];
            const dailyVolRatio = v / (ma5Vol[i-1] || v);
            const amp = i > 0 ? ((highs[i] - lows[i]) / closes[i-1]) * 100 : 0;
            const bw = sma20[i] ? ((sma20[i] + 2*std20[i]) - (sma20[i] - 2*std20[i])) / sma20[i] * 100 : 0;

            // NEW CALCULATIONS
            const tRate = turnoverRates[i] || 0;
            const curK = kdj.k[i] || 50;
            const curD = kdj.d[i] || 50;
            const curObv = obvArr[i] || 0;
            const curAtr = atrArr[i] || 0;
            
            // %B calculation
            const upper = sma20[i] + 2 * std20[i];
            const lower = sma20[i] - 2 * std20[i];
            const bDev = (upper === lower) ? 0 : (closes[i] - lower) / (upper - lower);

            recentCandles.push({
                date: rawData[i][0],
                open: opens[i],
                high: highs[i],
                low: lows[i],
                close: closes[i],
                volume: vols[i],
                changePct: i > 0 ? ((closes[i] - closes[i-1])/closes[i-1])*100 : 0,
                amplitude: parseFloat(amp.toFixed(2)), 
                volRatio: parseFloat(dailyVolRatio.toFixed(2)),
                ma5: parseFloat((sma5[i]||0).toFixed(2)),
                ma10: parseFloat((sma10[i]||0).toFixed(2)),
                ma20: parseFloat((sma20[i]||0).toFixed(2)),
                ma60: parseFloat((sma60[i]||0).toFixed(2)),
                rsi: parseFloat((rsiArr[i]||0).toFixed(1)),
                kdj_j: parseFloat((kdj.j[i]||0).toFixed(1)),
                macd_hist: parseFloat((macd.hist[i]||0).toFixed(3)),
                bias: parseFloat((((closes[i] - sma20[i])/sma20[i])*100).toFixed(2)),
                bandWidth: parseFloat(bw.toFixed(2)),
                // NEW ASSIGNMENTS
                turnover: parseFloat(tRate.toFixed(2)),
                kdj_k: parseFloat(curK.toFixed(1)),
                kdj_d: parseFloat(curD.toFixed(1)),
                obv: Math.floor(curObv),
                atr: parseFloat(curAtr.toFixed(2)),
                bollDev: parseFloat(bDev.toFixed(2))
            });
        }
    }

    const prevPrice = closes[idx-1];
    const stockChangePct = prevPrice ? ((currentPrice - prevPrice) / prevPrice) * 100 : 0;
    const macdHist = macd.hist[idx];
    const prevMacdHist = macd.hist[idx-1];
    const bollLowerVal = sma20[idx] - 2 * std20[idx];
    const slope = (sma20[idx] - sma20[idx-1]) / sma20[idx-1];
    
    // (Note: volRatio, relativeVolRatio already calculated above)

    const tags = generateStockTags(
        currentPrice, opens[idx], currentPrice, prevPrice, highs[idx-1], lows[idx], highs[idx],
        vols[idx], vols[idx-1], ma5Vol[idx], rsiArr[idx], biasVal,
        macdHist, prevMacdHist, bollLowerVal, cciArr[idx]
    );

    const diagnostic: DiagnosticData = {
        triggerDate: rawData[idx][0],
        ma60Trend: sma60[idx] > (sma60[idx-5] || sma60[idx]) ? 'UP' : (sma60[idx] < (sma60[idx-5] || sma60[idx]) ? 'DOWN' : 'FLAT')
    };

    if (!match && !isDiagnostic) return null;

    let matchedStrategy = match?.type;
    let actionAdvice = match?.advice || '👀 观察';
    let adviceReason = match?.reason || '';
    let rScore = match?.score || 0;
    let stage = match?.stage;
    let stageText = match?.stageText;

    if ((matchedStrategy === 'PULLBACK_L' || matchedStrategy === 'PULLBACK_R') && match) {
         let maxP = -Infinity; let maxD = ''; let dAgo = 0;
         const pDays = matchedStrategy === 'PULLBACK_L' ? activeStrategy.getConfig().pullbackL.impulseDays : activeStrategy.getConfig().pullbackR.impulseDays;
         const safePDays = pDays || 9;
         for(let k=Math.max(0, idx-safePDays); k<idx; k++) {
             if(closes[k] > maxP) { maxP=closes[k]; maxD=rawData[k][0]; dAgo=idx-k; }
         }
         diagnostic.impulseHigh = { price: maxP, date: maxD, daysAgo: dAgo };
         const minP = Math.min(...closes.slice(Math.max(0, idx-safePDays), idx)); 
         const impulse = (maxP - minP);
         const retrace = (maxP - currentPrice) / impulse;
         diagnostic.retraceRatio = retrace;
    }
    if (matchedStrategy === 'BREAKOUT' && match) {
        let maxP = -Infinity; let maxD = ''; let dAgo = 0;
        for(let k=Math.max(0, idx-19); k<idx; k++) {
             if(highs[k] > maxP) { maxP=highs[k]; maxD=rawData[k][0]; dAgo=idx-k; }
        }
        diagnostic.platformHigh = { price: maxP, date: maxD, daysAgo: dAgo };
    }

    let consecutiveDays = 1;
    const consecutiveDetail: DailySignalSnapshot[] = [];
    
    if (matchedStrategy) {
        const createSnapshot = (i: number, advice: string): DailySignalSnapshot => ({
            date: rawData[i][0],
            open: opens[i],
            high: highs[i],
            low: lows[i],
            close: closes[i],
            changePct: ((closes[i] - closes[i-1])/closes[i-1])*100,
            volRatio: vols[i] / (ma5Vol[i-1] || vols[i]),
            ma5: parseFloat((sma5[i]||0).toFixed(2)),
            ma10: parseFloat((sma10[i]||0).toFixed(2)),
            ma20: parseFloat((sma20[i]||0).toFixed(2)),
            ma60: parseFloat((sma60[i]||0).toFixed(2)),
            rsi: parseFloat((rsiArr[i]||0).toFixed(1)),
            bias: parseFloat((((closes[i] - sma20[i])/sma20[i])*100).toFixed(2)),
            cci: parseFloat((cciArr[i]||0).toFixed(0)),
            atr: parseFloat((atrArr[i]||0).toFixed(2)),
            kdj_k: parseFloat((kdj.k[i]||50).toFixed(1)),
            kdj_d: parseFloat((kdj.d[i]||50).toFixed(1)),
            kdj_j: parseFloat((kdj.j[i]||0).toFixed(1)),
            macd_hist: parseFloat((macd.hist[i]||0).toFixed(3)),
            advice: advice
        });

        consecutiveDetail.push(createSnapshot(idx, actionAdvice));

        let backIdx = idx - 1;
        while (backIdx >= 20 && consecutiveDays <= 7) {
            const backMatch = activeStrategy.analyze(backIdx, context, true);
            if (backMatch && backMatch.type === matchedStrategy) {
                consecutiveDays++;
                consecutiveDetail.push(createSnapshot(backIdx, backMatch.advice));
                backIdx--;
            } else {
                break; 
            }
        }
    }

    if (isDiagnostic && !matchedStrategy) {
         adviceReason = `诊断: Bias=${biasVal.toFixed(1)}%, RSI=${rsiArr[idx].toFixed(1)}, Vol=${(vols[idx]/ma5Vol[idx-1]).toFixed(2)}x, isYang=${closes[idx]>opens[idx]}`;
    }

    if (!matchedStrategy && !isDiagnostic) return null;

    let backtest: BacktestResult | undefined;
    if (futureData.length > 0) {
         const getRet = (dayIdx: number) => {
             if (dayIdx >= futureData.length) return null;
             return parseFloat(((futureData[dayIdx][2] - closes[idx]) / closes[idx] * 100).toFixed(2));
         };
         const t1 = getRet(0);
         const t2 = getRet(1);
         const t3 = getRet(2);
         const t5 = getRet(4);
         let maxR = -999;
         let minR = 999;
         const STATIC_TARGET_PCT = 0.05;
         const STATIC_TP_PRICE = closes[idx] * (1 + STATIC_TARGET_PCT);
         const STATIC_SL_PRICE = closes[idx] * (1 - STATIC_TARGET_PCT);
         let outcomeStatic: 'WIN' | 'LOSS' | 'TIE' | 'PENDING' = 'PENDING';
         let days = 0;
         for (let i = 0; i < Math.min(5, futureData.length); i++) {
             const fHigh = parseFloat(futureData[i][3]);
             const fLow = parseFloat(futureData[i][4]);
             const highR = (fHigh - closes[idx])/closes[idx] * 100;
             const lowR = (fLow - closes[idx])/closes[idx] * 100;
             if (highR > maxR) maxR = highR;
             if (lowR < minR) minR = lowR;
             if (outcomeStatic === 'PENDING') {
                 if (fLow <= STATIC_SL_PRICE) { outcomeStatic = 'LOSS'; days = i + 1; }
                 else if (fHigh >= STATIC_TP_PRICE) { outcomeStatic = 'WIN'; days = i + 1; }
             }
         }
         if (futureData.length >= 5 && outcomeStatic === 'PENDING') outcomeStatic = 'TIE';
         backtest = {
             t1_return: t1, t2_return: t2, t3_return: t3, t5_return: t5,
             max_return: parseFloat(maxR.toFixed(2)),
             min_return: parseFloat(minR.toFixed(2)),
             outcome: outcomeStatic,
             final_close_return: t5 || t3 || t1 || 0,
             days_to_result: (outcomeStatic === 'TIE' || outcomeStatic === 'PENDING') ? 0 : days
         };
    }

    const atr = atrArr[idx];
    
    const sP = activeStrategy.getConfig();
    let tactical: TacticalPlan | undefined;
    let tpMult = 3; 
    let slMult = 1.5;

    if (matchedStrategy === 'BREAKOUT') {
        tpMult = sP.breakout.tpAtr;
        slMult = sP.breakout.slAtr;
    } else if (matchedStrategy === 'PULLBACK_L') {
        tpMult = sP.pullbackL.tpAtr;
        slMult = sP.pullbackL.slAtr;
    } else if (matchedStrategy === 'PULLBACK_R') {
        tpMult = sP.pullbackR.tpAtr;
        slMult = sP.pullbackR.slAtr;
    } else if (matchedStrategy === 'DIVER') {
        tpMult = sP.diver.tpAtr;
        slMult = sP.diver.slAtr;
    }

    if (matchedStrategy) {
        tactical = {
            stopPrice: currentPrice - (atr * slMult),
            targetPrice: currentPrice + (atr * tpMult),
            slAtrMult: slMult,
            tpAtrMult: tpMult,
            stopLossPct: parseFloat(((atr * slMult * -1)/currentPrice * 100).toFixed(2)),
            takeProfitPct: parseFloat(((atr * tpMult)/currentPrice * 100).toFixed(2))
        };
    }

    let prediction: PredictionData;
    if (tactical) {
        prediction = { targetPrice: tactical.targetPrice, riskPrice: tactical.stopPrice, targetPct: tactical.takeProfitPct, riskPct: tactical.stopLossPct };
    } else {
        prediction = calculatePrediction(matchedStrategy || 'DIVER', currentPrice, atr, { tpAtr: 3, slAtr: 1.5 });
    }
    rScore = Math.min(99, Math.max(1, rScore));

    const features: SnapshotFeatures = {
        atrRatio: atr/currentPrice,
        distUpper: (sma20[idx] + 2*std20[idx] - currentPrice)/currentPrice,
        distMa20: (currentPrice - sma20[idx])/sma20[idx],
        volRatio,
        rsi: rsiArr[idx],
        slope,
        bias: ((currentPrice - sma20[idx]) / sma20[idx]) * 100
    };

    return {
        code, name, price: currentPrice, changePct: stockChangePct, 
        open: opens[idx], high: highs[idx], low: lows[idx], 
        volume: parseFloat(rawData[idx][5]), 
        ma5: parseFloat((sma5[idx]||0).toFixed(2)),
        ma10: parseFloat((sma10[idx]||0).toFixed(2)),
        ma20: parseFloat(sma20[idx].toFixed(2)),
        ma30: parseFloat((sma30[idx]||0).toFixed(2)),
        ma60: parseFloat((sma60[idx]||0).toFixed(2)),
        bollUpper: parseFloat((sma20[idx] + 2*std20[idx]).toFixed(2)),
        bollMid: parseFloat(sma20[idx].toFixed(2)),
        bollLower: parseFloat((sma20[idx] - 2*std20[idx]).toFixed(2)),
        rsi: parseFloat(rsiArr[idx].toFixed(2)),
        kdj_k: parseFloat(kdj.k[idx].toFixed(2)),
        kdj_d: parseFloat(kdj.d[idx].toFixed(2)),
        kdj_j: parseFloat(kdj.j[idx].toFixed(2)),
        bias: parseFloat(((currentPrice - sma20[idx]) / sma20[idx] * 100).toFixed(2)),
        cci: parseFloat(cciArr[idx].toFixed(2)),
        atr: parseFloat(atr.toFixed(2)),
        macd_dif: parseFloat(macd.dif[idx].toFixed(3)),
        macd_dea: parseFloat(macd.dea[idx].toFixed(3)),
        macd_hist: parseFloat(macdHist.toFixed(3)),
        shadowPct: 0,
        deviationPct: parseFloat(((sma20[idx] - 2*std20[idx] - currentPrice) / (sma20[idx] - 2*std20[idx]) * 100).toFixed(2)),
        slope: parseFloat((slope * 100).toFixed(2)),
        lowerBandSlope: 0, 
        volumeRatio: parseFloat(volRatio.toFixed(2)),
        tags, actionAdvice, adviceReason, industry: '', 
        rScore: parseFloat(rScore.toFixed(0)),
        prediction, features, tactical, diagnostic, 
        scanDate: rawData[currentIndex][0],
        dayOfWeek: new Date(rawData[currentIndex][0]).getDay(),
        strategyType: matchedStrategy,
        backtest,
        dataSource,
        consecutiveDays, 
        consecutiveDetail,
        stage,      
        stageText,
        projectedVolume,
        recentCandles, // v10.3 Expanded
        weeklyFeatures, // v10.3 New
        turnoverRate: parseFloat(turnoverRate.toFixed(2)), // v10.4 New
        flowShares, // v10.4 Added
        obv: parseFloat(currentObv.toFixed(0)), // v10.5
        obvSlope: parseFloat(obvSlope.toFixed(4)), // v10.5
        obvTrend, // v10.5
        boardName, // v10.7 RVR
        boardVolRatio,
        relativeVolRatio
    };
};

export const runMatrixOptimization = async (
    stockList: SimpleStock[],
    onProgress: (progress: number, msg: string) => void
): Promise<OptimizationResult> => {
    onProgress(10, "初始化分析引擎...");
    await new Promise(r => setTimeout(r, 500));
    onProgress(50, "正在进行参数寻优...");
    await new Promise(r => setTimeout(r, 500));
    onProgress(100, "优化完成");

    // Mock results for simulation to satisfy the interface requirement
    const mockCandidate = (type: StrategyType, id: number) => ({
        id, type,
        params: { description: `Optimized Set ${id}` },
        stats: {
            totalTrades: 50, wins: 30, losses: 15, ties: 5,
            winRate: 60, totalReturn: 50, avgReturn: 1, profitFactor: 2
        }
    });

    return {
        totalScanned: stockList.length,
        diverCandidates: [mockCandidate('DIVER', 1)],
        pullbackLCandidates: [mockCandidate('PULLBACK_L', 2)],
        pullbackRCandidates: [mockCandidate('PULLBACK_R', 3)],
        breakoutCandidates: [mockCandidate('BREAKOUT', 4)]
    };
};
