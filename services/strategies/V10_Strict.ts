
import { Strategy, MarketContext, SignalResult, AlgoConfig, StrategyType } from '../../types';

export class V10_Strict implements Strategy {
    public id = 'v10_strict_core';
    public version = '10.0.3-RVR-Strict';
    public name = 'V10 严选核心算法 (严苛RVR版)';
    public description = '参数全面收紧。已启用严苛 RVR 相对量比“一票否决”机制。';

    // --- V10.0 Strict Configuration ---
    private config: AlgoConfig = {
        diver: {
            pierceFactor: 0.96,  
            rsiMax: 20,          
            biasMax: -18,        
            tpAtr: 3.3,          
            slAtr: 1.4           
        },
        pullbackL: {
            impulseDays: 5,      
            impulseMin: 0.18,    
            retraceMax: 0.41,    
            volMax: 0.6,         
            slopeMin: 0.002,
            tpAtr: 4.8,          
            slAtr: 2.8           
        },
        pullbackR: {
            impulseDays: 5,      
            impulseMin: 0.18,    
            retraceMax: 0.41,    
            volMin: 1.2,         
            slopeMin: 0.002,
            tpAtr: 4.8,          
            slAtr: 2.8           
        },
        breakout: {
            squeezeDays: 3,      
            squeezeTh: 0.25,     
            expandRate: 1.30,    
            volMin: 1.8,         
            volMinTrackB: 1.8,   
            volMaxTrackB: 3.5,   
            rsiMin: 55,          
            tpAtr: 3.4,          
            slAtr: 2.4           
        }
    };

    public getConfig(): AlgoConfig {
        return this.config;
    }

    public analyze(idx: number, context: MarketContext, isConsecutiveCheck = false): SignalResult | null {
        const { 
            closes, opens, highs, lows, vols, 
            sma20, sma60, std20, ma5Vol, 
            rsiArr, cciArr, atrArr, kdj, macd, 
            relativeVolRatio // Injected RVR
        } = context;

        const rvr = relativeVolRatio || 1.0;

        if (idx < 20 || idx >= closes.length) return null;

        const currentPrice = closes[idx];
        const prevPrice = closes[idx-1];
        
        const ma20Val = sma20[idx];
        const ma60Val = sma60[idx];
        const ma60Prev = sma60[idx-5] || ma60Val;
        const isTrendUp = ma60Val > ma60Prev && currentPrice > ma60Val;

        const stdVal = std20[idx];
        const bollUpper = ma20Val + 2 * stdVal;
        const bollLower = ma20Val - 2 * stdVal;
        const bandWidth = (bollUpper - bollLower) / ma20Val;
        
        const rsi = rsiArr[idx];
        const cci = cciArr[idx];
        const vol = vols[idx];
        const volAvg = ma5Vol[idx-1] || vol;
        const volRatio = vol / volAvg;
        const bias = ((currentPrice - ma20Val) / ma20Val) * 100;
        const kdjJ = kdj.j[idx];
        const macdHist = macd.hist[idx];
        const prevMacdHist = macd.hist[idx-1];
        
        const prevMa20 = sma20[idx-1];
        const slope = prevMa20 ? (ma20Val - prevMa20) / prevMa20 : 0;
        
        const isYang = currentPrice > opens[idx]; // Close > Open
        const stockChangePct = ((currentPrice - prevPrice) / prevPrice) * 100;

        if (!isConsecutiveCheck && stockChangePct > 9.5) return null;

        const p = this.config;
        let result: SignalResult | null = null;

        let high19_prev = -Infinity;
        const startHigh19 = Math.max(0, idx - 19);
        for (let k = startHigh19; k < idx; k++) {
            if (highs[k] > high19_prev) high19_prev = highs[k];
        }

        // 1. BREAKOUT (TIGHTENED)
        if (isConsecutiveCheck || stockChangePct > context.indexChangePct) {
            if (currentPrice > high19_prev) {
                if (currentPrice > bollUpper * 0.99 && isYang) {
                    let isSqueezed = true;
                    const checkDays = p.breakout.squeezeDays;
                    for (let k = 1; k <= checkDays; k++) {
                        const prevBw = (sma20[idx-k] + 2*std20[idx-k] - (sma20[idx-k] - 2*std20[idx-k])) / sma20[idx-k];
                        if ((prevBw || 1) > p.breakout.squeezeTh) { isSqueezed = false; break; } 
                    }
                    const prevBw1 = (sma20[idx-1] + 2*std20[idx-1] - (sma20[idx-1] - 2*std20[idx-1])) / sma20[idx-1];
                    const expansion = bandWidth / (prevBw1 || 1);

                    if (isSqueezed && expansion > p.breakout.expandRate && volRatio > p.breakout.volMin && rsi > p.breakout.rsiMin) {
                        result = { type: 'BREAKOUT', advice: '🚀 S级:完美突破', score: 85 + (expansion * 10), reason: `S级: 压缩${checkDays}天` };
                    }
                }
            }
            // Track B (Trend Breakout)
            if (!result && currentPrice > high19_prev) {
                if (currentPrice > bollUpper && slope > 0.002) {
                    if (volRatio > p.breakout.volMinTrackB && volRatio < p.breakout.volMaxTrackB) {
                        if (bias < 12 && rsi > 60 && cci > 80 && macdHist > prevMacdHist) {
                                result = { type: 'BREAKOUT', advice: '🚀 趋势突破', score: 75 + volRatio * 5, reason: `趋势B: 创新高` };
                        }
                    }
                }
            }
        }

        // 2. PULLBACK (TIGHTENED)
        if (!result && isTrendUp && lows[idx] > ma60Val) {
            let maxClose = -Infinity;
            let minClose = Infinity;
            const startIdx = Math.max(0, idx - p.pullbackL.impulseDays);
            for(let k=startIdx; k<idx; k++) {
                if (closes[k] > maxClose) maxClose = closes[k];
                if (closes[k] < minClose) minClose = closes[k];
            }
            const impulse = (maxClose - minClose) / minClose;
            const retrace = (maxClose - currentPrice) / (maxClose - minClose);
            const distFromHigh = (maxClose - currentPrice) / maxClose;

            if (distFromHigh > 0.03) {
                if (impulse > p.pullbackL.impulseMin && retrace < p.pullbackL.retraceMax && volRatio < p.pullbackL.volMax) {
                    result = { type: 'PULLBACK_L', advice: '🔥 S级:主力锁仓', score: 85 + (1.0 - volRatio) * 10, reason: `S级: 回撤${(retrace*100).toFixed(0)}%` };
                }
                else if (impulse > 0.15 && retrace < 0.50 && volRatio > 1.2 && macdHist > 0) {
                    result = { type: 'PULLBACK_R', advice: '🔸 A级:趋势回踩', score: 70 + (macdHist * 50), reason: `A级: MACD红柱` };
                }
            }
        }

        // 3. DIVER (STRICT MODE)
        if (!result) {
            const lowerShadowLen = Math.min(opens[idx], currentPrice) - lows[idx];
            const lowerShadowPct = (lowerShadowLen / currentPrice) * 100;
            const isResistance = (isYang) || (lowerShadowPct > 1.5);
            const isStabilized = isYang || (currentPrice > prevPrice);

            if (lows[idx] <= bollLower * p.diver.pierceFactor && rsi < p.diver.rsiMax && bias < p.diver.biasMax && isResistance && isStabilized) {
                    result = { type: 'DIVER', advice: '💎 S级:深海宝藏', score: 90 + (30 - rsi), reason: `S级: 阳线确认, RSI=${rsi.toFixed(1)}` };
            }
            else if (cci < -150 && rsi < 35 && bias < -12 && (kdjJ < 10 || (kdjJ > kdj.j[idx-1])) && isResistance && isStabilized) {
                    result = { type: 'DIVER', advice: '🔹 A级:超跌反弹', score: 75 + (35 - rsi), reason: `A级: 企稳信号, CCI=${cci.toFixed(0)}` };
            }
        }

        // --- RVR FILTER LAYER (STRICT) ---
        if (result) {
            const volInfo = `V=${volRatio.toFixed(2)}|RVR=${rvr.toFixed(2)}`;
            
            if (result.type === 'PULLBACK_L') {
                if (rvr > 0.9) return null; // Must be quieter than board
                result.reason += ` | ${volInfo}`;
            }
            if (result.type === 'PULLBACK_R') {
                if (rvr < 1.0) return null; // Must be stronger than board
                result.reason += ` | ${volInfo}`;
            }
            if (result.type === 'BREAKOUT') {
                if (rvr < 0.95) return null; // Must at least match board
                result.reason += ` | ${volInfo}`;
            }
            if (result.type === 'DIVER') {
                if (rvr < 0.75) return null; // No Zombies
                result.reason += ` | ${volInfo}`;
            }
        }

        return result;
    }
}
