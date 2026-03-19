import { IndexData, MarketStatus, MarketWeather, SectorInfo, MarketBoardStatus } from '../types';
import { fetchSectorRankings } from './sectorService';

const API_PREFIX = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';

// --- Utils ---

const getLocalTodayStr = () => {
    const offset = new Date().getTimezoneOffset() * 60000;
    const localDate = new Date(Date.now() - offset);
    return localDate.toISOString().split('T')[0];
};

// --- Indicators ---

const calcSMA = (data: number[], period: number) => {
    if (data.length < period) return 0;
    const slice = data.slice(data.length - period);
    const sum = slice.reduce((a, b) => a + b, 0);
    return sum / period;
};

const calcStdDev = (data: number[], sma: number, period: number) => {
    if (data.length < period) return 0;
    const slice = data.slice(data.length - period);
    const sumSquareDiff = slice.reduce((a, b) => a + Math.pow(b - sma, 2), 0);
    return Math.sqrt(sumSquareDiff / period);
};

const calcRSI = (prices: number[], period: number = 6) => {
    if (prices.length < period + 1) return 50;
    let gains = 0, losses = 0;
    for (let i = prices.length - period; i < prices.length; i++) {
        const diff = prices[i] - prices[i - 1];
        if (diff >= 0) gains += diff; else losses += Math.abs(diff);
    }
    if (losses === 0) return 100;
    const rs = gains / losses;
    return 100 - (100 / (1 + rs));
};

// --- Mock Data Generator (Fallback) ---
const generateMockIndex = (code: string, name: string): IndexData & { bollLower?: number, bollUpper?: number } => {
    const isSh = code.includes('sh');
    const base = isSh ? 3300 : 2200;
    const volatility = (Math.random() - 0.5) * 40;
    const current = base + volatility;
    const changePct = parseFloat(((volatility / base) * 100).toFixed(2));
    
    return {
        code, name,
        current: parseFloat(current.toFixed(2)),
        changePct,
        ma20: base,
        rsi: 50,
        volume: 200000000,
        isAboveMa20: current > base,
        pattern: '模拟推演',
        bias: 0,
        regime: 'SHOCK',
        bollLower: base * 0.95,
        bollUpper: base * 1.05
    };
};

// --- Time Progress Helper ---
const getTradingTimeRatio = (): number => {
    const now = new Date();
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

// --- Helper: Convert Codes for EastMoney API ---
const toEmSecId = (code: string): string => {
    if (code.startsWith('sh')) return `1.${code.replace('sh', '')}`;
    if (code.startsWith('sz')) return `0.${code.replace('sz', '')}`;
    if (code.startsWith('bj')) return `0.${code.replace('bj', '')}`;
    return `0.${code}`;
};

// --- Fetch Real Market Breadth ---
const fetchRealMarketCounts = async (): Promise<{ up: number, down: number, flat: number }> => {
    // 1.000001 = SH Index, 0.399001 = SZ Component
    const urlSH = `https://push2.eastmoney.com/api/qt/stock/get?fields=f104,f105,f106&secid=1.000001`;
    const urlSZ = `https://push2.eastmoney.com/api/qt/stock/get?fields=f104,f105,f106&secid=0.399001`;
    try {
        const [resSH, resSZ] = await Promise.all([fetch(urlSH), fetch(urlSZ)]);
        const j1 = await resSH.json();
        const j2 = await resSZ.json();
        
        const result = {
            up: (j1?.data?.f104 || 0) + (j2?.data?.f104 || 0),
            down: (j1?.data?.f105 || 0) + (j2?.data?.f105 || 0),
            flat: (j1?.data?.f106 || 0) + (j2?.data?.f106 || 0)
        };

        if (result.up + result.down < 10) return { up: 2500, down: 2500, flat: 300 };
        return result;
    } catch {
        return { up: 2500, down: 2500, flat: 300 };
    }
};

// --- Helper: Fetch Index History for AI ---
export const fetchIndexHistoryForAI = async (code: string, targetDate?: string): Promise<string> => {
    // EastMoney K-Line API
    const secId = toEmSecId(code);
    const url = `${API_PREFIX}?secid=${secId}&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56&klt=101&fqt=1&lmt=60&end=20500101`;
    
    try {
        const res = await fetch(url);
        const json = await res.json();
        let klines = json?.data?.klines; // ["2023-10-01,Open,Close,High,Low,Vol,...", ...]
        
        if (!klines || !Array.isArray(klines)) return "暂无历史数据";

        // Parse EastMoney string format to object array for filtering
        let data = klines.map((item: string) => {
            const p = item.split(',');
            return { date: p[0], open: p[1], close: p[2], high: p[3], low: p[4], vol: p[5] };
        });

        if (targetDate) {
            const idx = data.findIndex((d: any) => d.date === targetDate);
            if (idx !== -1) {
                data = data.slice(0, idx + 1);
            } else {
                data = data.filter((d: any) => d.date <= targetDate);
            }
        }

        const recentData = data.slice(-20);
        const todayStr = getLocalTodayStr();
        const isToday = !targetDate || targetDate === todayStr;
        const timeRatio = getTradingTimeRatio();

        return recentData.map((d: any, index: number) => {
            let volStr = "";
            const vol = parseFloat(d.vol);
            
            if (index === recentData.length - 1 && isToday && timeRatio < 1.0) {
                const projVol = vol / timeRatio;
                volStr = `量:${(vol/10000).toFixed(0)}万(预${(projVol/10000).toFixed(0)}万)`;
            } else {
                volStr = `量:${(vol/10000).toFixed(0)}万`;
            }

            return `[${d.date}] 开:${d.open} 收:${d.close} 高:${d.high} 低:${d.low} ${volStr}`;
        }).join('\n');
    } catch (e) {
        return "数据获取失败";
    }
};

export const getMarketAnalysisPrompt = async (
    targetDate?: string, 
    marketCounts?: { up: number, down: number, flat: number }
): Promise<string> => {
    const todayStr = getLocalTodayStr();
    const isToday = !targetDate || targetDate === todayStr;
    
    const [shHistory, szHistory, kcHistory, sectors] = await Promise.all([
        fetchIndexHistoryForAI('sh000001', targetDate),
        fetchIndexHistoryForAI('sz399006', targetDate),
        fetchIndexHistoryForAI('sh000680', targetDate), 
        isToday ? fetchSectorRankings() : Promise.resolve([]) 
    ]);

    const topSectors = sectors.sort((a,b) => b.changePct - a.changePct).slice(0, 5);
    const bottomSectors = sectors.sort((a,b) => a.changePct - b.changePct).slice(0, 5);

    let sectorContext = "";
    if (isToday) {
        sectorContext = `
    **今日实时板块表现**:
    🔥 领涨: ${topSectors.map(s => `${s.name}(+${s.changePct.toFixed(2)}%)`).join(', ')}
    🧊 领跌: ${bottomSectors.map(s => `${s.name}(${s.changePct.toFixed(2)}%)`).join(', ')}
        `;
    } else {
        sectorContext = `
    **板块表现**: (因回溯历史模式，暂无法提供当日板块排行，请主要基于指数K线形态进行分析)
        `;
    }

    let breadthContext = "";
    if (marketCounts) {
        breadthContext = `
    **全市场广度 (Market Breadth)**:
    - 🔴 上涨家数: ${marketCounts.up}
    - 🟢 下跌家数: ${marketCounts.down}
    - ⚪ 平盘家数: ${marketCounts.flat}
        `;
    } else if (isToday) {
        try {
            const counts = await fetchRealMarketCounts();
            breadthContext = `
    **全市场广度 (Market Breadth)**:
    - 🔴 上涨家数: ${counts.up}
    - 🟢 下跌家数: ${counts.down}
    - ⚪ 平盘家数: ${counts.flat}
            `;
        } catch (e) {}
    }

    const timeRatio = getTradingTimeRatio();
    let volumeNote = "";
    if (isToday && timeRatio < 1.0) {
        volumeNote = `⚠️ **特别注意**: 当前为盘中交易时间 (进度 ${(timeRatio*100).toFixed(0)}%)。K线数据中的成交量已包含“预”字标注的**全天预测值**。`;
    }

    return `
    **分析时间锚点**: ${targetDate || '最新实时'}
    
    ${volumeNote}

    **上证指数 (SH000001) K线数据 (含预测量)**:
    ${shHistory}

    **创业板指 (SZ399006) K线数据 (含预测量)**:
    ${szHistory}

    **科创综指 (SH000680) K线数据 (含预测量)**:
    ${kcHistory}

    ${breadthContext}

    ${sectorContext}

    **你的身份**: 
    你不是一个只会报数据的机器，而是一位**有血有肉、经验丰富的老练操盘手**。
    
    **任务**:
    请像和朋友聊天一样，对当时的盘面进行推演。
    1. **看大势**: 告诉我当时是处于什么阶段？**请特别对比科创板(硬科技)与主板的强弱关系**。
    2. **看情绪**: 结合上涨家数和下跌家数，判断市场真实温度。
    3. **看量能**: 量能配合吗？大家是恐慌还是贪婪？(如果是盘中，请基于预测量判断)
    4. **给策略**: 如果是我在那一天收盘后，明天的剧本大概率怎么走？我该满仓干还是空仓跑？
    
    **要求**:
    - 语言通俗犀利，可以使用“诱多”、“杀跌”、“护盘”、“二八分化”等行话。
    - 不要列举所有数据，挑重点说。
    `;
};

// --- Core Fetcher ---
const fetchIndexData = async (code: string, name: string, targetDate?: string): Promise<IndexData & { bollLower?: number, bollUpper?: number, prevHigh?: number, prevRsi?: number } | null> => {
    // Use EastMoney for reliable Index Data
    const secId = toEmSecId(code);
    const url = `${API_PREFIX}?secid=${secId}&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf52%2Cf53%2Cf54%2Cf55%2Cf56&klt=101&fqt=1&lmt=320&end=20500101`;
    
    try {
        const res = await fetch(url);
        const json = await res.json();
        const klines = json?.data?.klines; // Strings "Date,Open,Close,High,Low,Vol"
        
        if (!klines || !Array.isArray(klines) || klines.length < 30) return generateMockIndex(code, name);

        // Parse
        const fullData = klines.map((s: string) => {
            const p = s.split(',');
            return [p[0], parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3]), parseFloat(p[4]), parseFloat(p[5])];
        });

        let targetIndex = fullData.length - 1;
        if (targetDate) {
            targetIndex = fullData.findIndex((d: any) => d[0] === targetDate);
            if (targetIndex === -1) {
                const targetTime = new Date(targetDate).getTime();
                for(let i=fullData.length-1; i>=0; i--) {
                    if (new Date(fullData[i][0]).getTime() <= targetTime) {
                        targetIndex = i;
                        break;
                    }
                }
            }
        }

        const sliced = fullData.slice(0, targetIndex + 1);
        const closes = sliced.map((d: any) => d[2]);
        
        const current = closes[closes.length-1];
        const prev = closes[closes.length-2];
        const changePct = ((current - prev) / prev) * 100;
        
        const ma20 = calcSMA(closes, 20);
        const std20 = calcStdDev(closes, ma20, 20);
        const bollUpper = ma20 + 2 * std20;
        const bollLower = ma20 - 2 * std20;
        
        const rsi = calcRSI(closes, 6);
        const bias = ((current - ma20) / ma20) * 100;

        let prevHigh = -Infinity;
        let prevRsi = -Infinity;
        for(let i=closes.length-10; i<closes.length-1; i++) {
            if (closes[i] > prevHigh) {
                prevHigh = closes[i];
                prevRsi = calcRSI(closes.slice(0, i+1), 6); 
            }
        }

        const rawVol = sliced[sliced.length-1][5] as number;
        const timeRatio = getTradingTimeRatio();
        let finalVol = rawVol;
        const todayStr = getLocalTodayStr();
        const isToday = !targetDate || targetDate === todayStr;
        if (isToday && timeRatio < 1.0) {
            finalVol = rawVol / timeRatio;
        }

        return {
            code, name, current, changePct, ma20, rsi,
            volume: finalVol, 
            isAboveMa20: current >= ma20,
            pattern: '',
            bias,
            regime: 'SHOCK',
            bollUpper,
            bollLower,
            prevHigh,
            prevRsi
        };

    } catch (e) {
        return generateMockIndex(code, name);
    }
};

// --- v10.7 Market Board Status Fetcher (Optimized for Stability) ---
export const fetchMarketBoardStatus = async (targetDate?: string): Promise<MarketBoardStatus> => {
    // 5 Major Indices for RVR (Relative Volume Ratio)
    const codes = [
        { c: 'sh000001', n: '上证指数' },
        { c: 'sz399001', n: '深证成指' },
        { c: 'sz399006', n: '创业板指' },
        { c: 'sh000680', n: '科创综指' },
        { c: 'bj899050', n: '北证50' }
    ];

    const calculateIndexVolRatio = async (code: string, targetDate?: string): Promise<number> => {
        // Use EastMoney API for reliable index data (CORS friendly)
        const secId = toEmSecId(code);
        // f51: Date, f56: Volume
        const url = `${API_PREFIX}?secid=${secId}&fields1=f1%2Cf2%2Cf3%2Cf4%2Cf5%2Cf6&fields2=f51%2Cf56&klt=101&fqt=1&lmt=60&end=20500101`;
        
        try {
            const res = await fetch(url);
            const json = await res.json();
            const klines = json?.data?.klines;
            
            if (!klines || !Array.isArray(klines) || klines.length < 6) return 1.0;

            const data = klines.map((item: string) => {
                const parts = item.split(',');
                return {
                    date: parts[0],
                    vol: parseFloat(parts[1])
                };
            });

            // Find Target Index
            let targetIdx = -1;
            if (targetDate) {
                const found = data.findIndex(d => d.date === targetDate);
                if (found !== -1) {
                    targetIdx = found;
                } else {
                     for(let i=data.length-1; i>=0; i--) {
                        if (data[i].date <= targetDate) { 
                            targetIdx = i; 
                            break; 
                        }
                     }
                }
            } else {
                targetIdx = data.length - 1;
            }
            
            if (targetIdx < 5) return 1.0;

            let volSum = 0;
            for(let i=1; i<=5; i++) {
                volSum += data[targetIdx-i].vol;
            }
            const ma5Vol = volSum / 5;
            
            let currVol = data[targetIdx].vol;
            
            const todayStr = getLocalTodayStr();
            const targetDateStr = data[targetIdx].date;
            
            if ((!targetDate || targetDate === todayStr) && targetDateStr === todayStr) {
                const ratio = getTradingTimeRatio();
                if (ratio < 1.0) currVol = currVol / ratio;
            }

            return parseFloat((currVol / (ma5Vol || 1)).toFixed(2));
        } catch (e) {
            // Suppress error log to avoid noise, return default
            return 1.0;
        }
    };

    const [shVR, szVR, cnVR, kcVR, bjVR] = await Promise.all(codes.map(c => calculateIndexVolRatio(c.c, targetDate)));

    return {
        shVolRatio: shVR,
        szComponentVolRatio: szVR,
        chiNextVolRatio: cnVR,
        star50VolRatio: kcVR,
        beijingVolRatio: bjVR
    };
};

export const refineMarketStatus = (base: MarketStatus, up: number, down: number): MarketStatus => {
    return { ...base, upCount: up, downCount: down, isRealStats: true };
};

// --- v10.2 Predictive Engine ---
const analyzeIndexRegime = (idx: any, adRatio: number): { 
    weather: MarketWeather, 
    phaseText: string,      
    riskTip: string,
    recStrategy: string     
} => {
    const { current, bollUpper, bollLower, rsi, prevHigh, prevRsi, changePct, bias } = idx;
    
    // 1. Heatwave (Band Walk) - Strong Bull
    if (current > bollUpper * 0.99 && adRatio > 0.6) {
        return {
            weather: 'SUNNY',
            phaseText: '主升浪 (高潮)',
            riskTip: '指数骑线布林上轨，赚钱效应极强，可适当追涨。',
            recStrategy: 'BREAKOUT (追突)'
        };
    }

    // 2. Storm Warning (Top Divergence)
    if ((current > prevHigh && rsi < prevRsi && rsi > 60) || (rsi > 80 && adRatio < 0.4)) {
        return {
            weather: 'THUNDER',
            phaseText: '顶背离 (滞涨)',
            riskTip: '指数新高但动能衰竭，警惕T+1回调，严禁追高。',
            recStrategy: 'WAIT / 减仓'
        };
    }

    // 3. Oversold Recovery
    if (current < bollLower || bias < -3) {
        return {
            weather: 'CLOUDY',
            phaseText: '超跌区 (黄金坑)',
            riskTip: '指数严重超卖，随时可能暴力反弹，适合左侧博弈。',
            recStrategy: 'DIVER (抄底)'
        };
    }

    // 4. Normal Trends
    if (idx.isAboveMa20) {
        if (adRatio > 0.5) {
             return { 
                 weather: 'SUNNY', 
                 phaseText: '多头趋势 (良性)', 
                 riskTip: '市场震荡上行，个股机会多，适合低吸。',
                 recStrategy: 'PULLBACK_L/R (低吸)'
             };
        } else {
             return { 
                 weather: 'CLOUDY', 
                 phaseText: '赚指数不赚钱', 
                 riskTip: '权重护盘但题材分化，操作难度大，聚焦龙头。',
                 recStrategy: 'BREAKOUT (聚焦)' 
             };
        }
    } else {
        if (changePct < -1.5) {
             return { 
                 weather: 'THUNDER', 
                 phaseText: '破位杀跌 (冰点)', 
                 riskTip: '空头宣泄中，不要盲目接刀，等待企稳。',
                 recStrategy: 'WAIT (空仓)' 
             };
        }
        return { 
            weather: 'RAINY', 
            phaseText: '弱势震荡 (阴跌)', 
            riskTip: '均线压制，尝试博弈反弹或观望。',
            recStrategy: 'DIVER (轻仓)' 
        };
    }
};

export const fetchMarketStatus = async (targetDate?: string): Promise<MarketStatus> => {
    const [sh, sz, kc] = await Promise.all([
        fetchIndexData('sh000001', '上证指数', targetDate),
        fetchIndexData('sz399006', '创业板指', targetDate),
        fetchIndexData('sh000680', '科创综指', targetDate) // Use 000680 for visual consistency
    ]);

    const boardStatus = await fetchMarketBoardStatus(targetDate);

    const todayStr = getLocalTodayStr();
    const isToday = !targetDate || targetDate === todayStr;
    let up = 0, down = 0, flat = 0;
    
    if (isToday) {
        try {
            const counts = await fetchRealMarketCounts();
            up = counts.up; down = counts.down; flat = counts.flat;
        } catch(e) {
            up = 2500; down = 2500; flat = 300; // Fallback
        }
    } else {
        const avgChg = (sh!.changePct + sz!.changePct)/2;
        const total = 5300;
        const ratio = Math.min(0.95, Math.max(0.05, 0.5 + avgChg * 0.2));
        up = Math.floor(total * ratio);
        down = total - up;
    }

    const adRatio = up / (up + down + 1);

    const shAnalysis = analyzeIndexRegime(sh, adRatio);
    const szAnalysis = analyzeIndexRegime(sz, adRatio);

    let weather = shAnalysis.weather;
    if (shAnalysis.weather === 'THUNDER' || szAnalysis.weather === 'THUNDER') weather = 'THUNDER';
    
    let finalPos = '空仓/轻仓';
    if (shAnalysis.phaseText.includes('主升') || szAnalysis.phaseText.includes('主升')) finalPos = '7成+ (重仓)';
    else if (shAnalysis.phaseText.includes('多头') || szAnalysis.phaseText.includes('多头')) finalPos = '5-6成';
    else if (shAnalysis.phaseText.includes('超跌')) finalPos = '3成 (博弈)';

    let primaryStrategy = "观望 (Wait)";
    if ((shAnalysis.recStrategy.includes('BREAKOUT') || szAnalysis.recStrategy.includes('BREAKOUT')) && adRatio > 0.4) {
        primaryStrategy = "BREAKOUT (聚焦)";
    } 
    else if (shAnalysis.recStrategy.includes('PULLBACK') || szAnalysis.recStrategy.includes('PULLBACK')) {
        primaryStrategy = "PULLBACK_L/R (低吸)";
    }
    else if (shAnalysis.recStrategy.includes('DIVER') || szAnalysis.recStrategy.includes('DIVER')) {
        primaryStrategy = "DIVER (博弈)";
    }
    else {
        primaryStrategy = "观望 (Wait)";
    }
    
    const combinedRisk = `【沪】${shAnalysis.phaseText}: ${shAnalysis.riskTip} 【创】${szAnalysis.phaseText}: ${szAnalysis.riskTip}`;

    return {
        sh: sh!, sz: sz!, kc: kc!, 
        boardStatus, 
        weather,
        shTemp: 0, szTemp: 0, 
        temperature: 0, 
        shStrategy: shAnalysis.phaseText,
        szStrategy: szAnalysis.phaseText,
        suggestion: {
            position: finalPos,
            action: shAnalysis.phaseText.includes('杀跌') ? '空仓避险' : '按策略出击',
            riskTip: combinedRisk,
            primaryStrategy: primaryStrategy
        },
        sentiment: Math.floor(adRatio * 100),
        upCount: up, downCount: down, flatCount: flat,
        styleSpread: parseFloat((sh!.changePct - sz!.changePct).toFixed(2)),
        isRealStats: isToday,
        loading: false
    };
};