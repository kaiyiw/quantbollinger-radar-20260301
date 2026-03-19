
import { Strategy, MarketContext, SignalResult, AlgoConfig, StrategyType } from '../../types';

export class V10_1_Adaptive implements Strategy {
    public id = 'v10_1_adaptive';
    public version = '10.1.2-Adaptive-RVR';
    public name = 'V10.1 自适应博弈算法 (严苛RVR版)';
    public description = '修复大跌日漏选问题。已启用严苛 RVR 滤网。';

    private config: AlgoConfig = {
        diver: {
            pierceFactor: 1.0,   
            rsiMax: 25,          
            biasMax: -12,        
            tpAtr: 2.5,          
            slAtr: 1.5           
        },
        pullbackL: {
            impulseDays: 10,     
            impulseMin: 0.12,    
            retraceMax: 0.50,    
            volMax: 0.9,         
            slopeMin: 0.001,     
            tpAtr: 4.0,          
            slAtr: 2.0           
        },
        pullbackR: {
            impulseDays: 10,     
            impulseMin: 0.12,    
            retraceMax: 0.50,    
            volMin: 1.2,         
            slopeMin: 0.001,     
            tpAtr: 4.0,          
            slAtr: 2.0           
        },
        breakout: {
            squeezeDays: 4,      
            squeezeTh: 0.20,     
            expandRate: 1.20,    
            volMin: 1.5,         
            volMinTrackB: 1.5,   
            volMaxTrackB: 4.0,   
            rsiMin: 50,          
            tpAtr: 3.0,          
            slAtr: 2.0           
        }
    };

    public getConfig(): AlgoConfig {
        return this.config;
    }

    public analyze(idx: number, context: MarketContext, isConsecutiveCheck = false): SignalResult | null {
        const { 
            closes, opens, highs, lows, vols, 
            sma5, sma20, sma60, std20, ma5Vol, 
            rsiArr, cciArr, atrArr, kdj, macd,
            relativeVolRatio
        } = context;

        const rvr = relativeVolRatio || 1.0;

        if (idx < 20 || idx >= closes.length) return null;

        const currentPrice = closes[idx];
        const prevPrice = closes[idx-1];
        const openPrice = opens[idx];
        
        const ma20Val = sma20[idx];
        const ma60Val = sma60[idx];
        
        const stdVal = std20[idx];
        const bollLower = ma20Val - 2 * stdVal;
        
        const rsi = rsiArr[idx];
        const vol = vols[idx];
        const volAvg = ma5Vol[idx-1] || vol;
        const volRatio = vol / volAvg;
        const bias = ((currentPrice - ma20Val) / ma20Val) * 100;
        
        const isYang = currentPrice > openPrice; 
        const isFakeYin = currentPrice > prevPrice && currentPrice < openPrice;
        const lowerShadow = Math.min(openPrice, currentPrice) - lows[idx];
        const lowerShadowPct = (lowerShadow / currentPrice) * 100;

        const p = this.config;
        let result: SignalResult | null = null;

        // 1. DIVER
        if (bias < p.diver.biasMax && rsi < p.diver.rsiMax) {
            const isPanicDump = volRatio > 1.2;
            const isDeepOversold = rsi < 15;
            
            if (isPanicDump || isDeepOversold || lowerShadowPct > 1.5) {
                result = { 
                    type: 'DIVER', 
                    advice: '💎 S级:恐慌极值', 
                    score: 95 + (20 - rsi), 
                    reason: `恐慌盘: Bias=${bias.toFixed(1)}%, RSI=${rsi.toFixed(1)}` 
                };
            }
        }
        else if (bias < -8 && rsi < 30) {
            const isStabilized = isYang || isFakeYin || (lowerShadowPct > 1.0);
            const isSupport = lows[idx] <= bollLower * 1.02; 

            if (isStabilized && isSupport) {
                result = { 
                    type: 'DIVER', 
                    advice: '🔹 A级:超跌企稳', 
                    score: 80 + (30 - rsi), 
                    reason: `企稳: 阳线/长腿` 
                };
            }
        }

        // 2. PULLBACK
        else if (currentPrice > ma60Val) {
            const ma60Slope = (ma60Val - sma60[idx-5]) / sma60[idx-5];
            if (ma60Slope > -0.005) {
                let maxClose = -Infinity;
                let startImpulseIdx = Math.max(0, idx - p.pullbackL.impulseDays);
                for(let k=startImpulseIdx; k<idx; k++) {
                    if (closes[k] > maxClose) maxClose = closes[k];
                }
                
                const distFromHigh = (maxClose - currentPrice) / maxClose;
                
                if (distFromHigh > 0.04 && distFromHigh < p.pullbackL.retraceMax) {
                    const distMa20 = Math.abs((currentPrice - ma20Val) / ma20Val);
                    const onSupport = distMa20 < 0.02 || (lows[idx] < ma20Val && currentPrice > ma20Val);
                    
                    if (onSupport && volRatio < p.pullbackL.volMax && macd.dif[idx] > 0) {
                        result = { 
                            type: 'PULLBACK_L', 
                            advice: '🔥 S级:缩量回踩', 
                            score: 85 + (1 - volRatio)*10, 
                            reason: `回踩: 踩MA20, 趋势向上` 
                        };
                    }
                }
            }
        }

        // 3. BREAKOUT
        else {
            let high19_prev = -Infinity;
            for (let k = Math.max(0, idx - 19); k < idx; k++) {
                if (highs[k] > high19_prev) high19_prev = highs[k];
            }

            if (currentPrice > high19_prev) {
                 const prevBandWidth = (std20[idx-5] * 4) / sma20[idx-5];
                 const currBandWidth = (std20[idx] * 4) / ma20Val;
                 const isExpanding = currBandWidth > prevBandWidth * 1.1;
                 const isStrongClose = (currentPrice - lows[idx]) / (highs[idx] - lows[idx]) > 0.7;

                 if (isExpanding && volRatio > p.breakout.volMin && isStrongClose && rsi > 55) {
                     result = {
                         type: 'BREAKOUT',
                         advice: '🚀 S级:放量突破',
                         score: 80 + volRatio * 5,
                         reason: `突破: 开口扩大`
                     };
                 }
            }
        }

        // --- RVR FILTER LAYER (STRICT) ---
        if (result) {
            const volInfo = `V=${volRatio.toFixed(2)}|RVR=${rvr.toFixed(2)}`;

            if (result.type === 'PULLBACK_L') {
                if (rvr > 0.9) return null; 
                result.reason += ` | ${volInfo}`;
            }
            if (result.type === 'PULLBACK_R') {
                if (rvr < 1.0) return null; 
                result.reason += ` | ${volInfo}`;
            }
            if (result.type === 'BREAKOUT') {
                if (rvr < 0.95) return null; 
                result.reason += ` | ${volInfo}`;
            }
            if (result.type === 'DIVER') {
                // For Diver Panic: Need high RVR
                if (result.advice.includes('恐慌') && rvr < 1.0) return null;
                // For Diver Stable: Need at least not dead
                if (!result.advice.includes('恐慌') && rvr < 0.75) return null;
                
                result.reason += ` | ${volInfo}`;
            }
        }

        return result;
    }
}
