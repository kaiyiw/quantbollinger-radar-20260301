
import { Strategy, MarketContext, SignalResult, AlgoConfig, StockStage } from '../../types';

export class V10_1_1_Smart implements Strategy {
    public id = 'v10_1_1_smart';
    public version = '10.7.3-Pullback-Fix';
    public name = 'V10.3 智能博弈算法 (低吸特化版)';
    public description = 'Pullback策略深度优化：引入动态均线支撑(20/30/60)、MACD动能滤网及三位一体筑底验证。';

    private config: AlgoConfig = {
        diver: {
            pierceFactor: 1.0,   
            rsiMax: 28,          
            biasMax: -10,        
            tpAtr: 2.5,          
            slAtr: 1.5,
            maxTurnover: 10,
            panicRVR: 0.9,  
            stableRVR: 0.4, 
        },
        pullbackL: {
            impulseDays: 25,     // Window to check for previous impulse
            impulseMin: 0.15,    // 15% rally required in window
            retraceMax: 0.55,    
            volMax: 0.8,         // STRICT: < 0.8 Land Volume
            slopeMin: -0.002,    // MA20 Slope tolerance
            tpAtr: 4.0,          
            slAtr: 2.0,
            minTurnover: 0.5,
            maxRVR: 0.95,        // STRICT: < 0.95
        },
        pullbackR: {
            impulseDays: 25,
            impulseMin: 0.15,
            retraceMax: 0.55,
            volMin: 1.2,         // REQUIRED: > 1.2 Volume Expansion
            slopeMin: -0.002,
            tpAtr: 4.0,
            slAtr: 2.0,
            minTurnover: 1.0,
            minRVR: 1.0,
        },
        breakout: {
            squeezeDays: 3,      
            squeezeTh: 0.30,     
            expandRate: 1.20,    
            volMin: 1.4,         
            volMinTrackB: 1.5,   
            volMaxTrackB: 4.0,   
            rsiMin: 55,          
            tpAtr: 3.5,          
            slAtr: 2.0,
            minTurnover: 2.5, 
            maxTurnover: 20,
            minRVR: 0.85,        
        }
    };

    public getConfig(): AlgoConfig {
        return this.config;
    }

    public analyze(idx: number, context: MarketContext, isConsecutiveCheck = false): SignalResult | null {
        const { 
            closes, opens, highs, lows, vols, 
            sma5, sma10, sma20, sma30, sma60, std20, ma5Vol, 
            rsiArr, atrArr, kdj, macd,
            turnoverRates, 
            obvArr, maObvArr,
            relativeVolRatio
        } = context;

        const rvr = relativeVolRatio || 1.0;

        if (idx < 30 || idx >= closes.length) return null;

        const currentPrice = closes[idx];
        const openPrice = opens[idx];
        const ma20Val = sma20[idx];
        const ma60Val = sma60[idx];
        const ma30Val = sma30[idx];
        
        const stdVal = std20[idx];
        
        const rsi = rsiArr[idx];
        const prevRsi = rsiArr[idx-1] || 50;
        const vol = vols[idx];
        const volAvg = ma5Vol[idx-1] || vol;
        const volRatio = vol / volAvg;
        const bias = ((currentPrice - ma20Val) / ma20Val) * 100;
        const slope = (ma20Val - sma20[idx-5]) / sma20[idx-5];
        
        const isYang = currentPrice > openPrice; 
        const lowerShadowPct = ((Math.min(openPrice, currentPrice) - lows[idx]) / currentPrice) * 100;
        const bodySize = Math.abs(currentPrice - openPrice) / openPrice;

        const turnover = turnoverRates[idx] || 0;

        const obv = obvArr[idx];
        const obvSlope = maObvArr[idx-5] ? (maObvArr[idx] - maObvArr[idx-5]) / Math.abs(maObvArr[idx-5]) : 0;

        const p = this.config;
        
        // -----------------------------------------------------------
        // 核心计算区 (Core Logic)
        // -----------------------------------------------------------
        let result: SignalResult | null = null;

        // 1. DIVER (Oversold / Left-Side)
        // Keep existing logic
        if (bias < p.diver.biasMax && rsi < p.diver.rsiMax) {
            let isValid = true;
            if (p.diver.maxTurnover && turnover > p.diver.maxTurnover) isValid = false;

            if (isValid) {
                const isPanic = volRatio > 1.2; 
                const isHookUp = rsi > prevRsi + 1; 
                const isGoldenNeedle = lowerShadowPct > 1.5;
                const obvDivergence = obvSlope > 0;

                if (isPanic || isHookUp || isGoldenNeedle || obvDivergence) {
                    let stage: StockStage = 'LEFT_DIVE';
                    let stageText = '🔪 左侧极值';
                    let scoreBoost = 0;
                    
                    if (obvDivergence) {
                        scoreBoost += 10;
                        stageText = '🐋 资金底背离';
                    }

                    if (isHookUp && isYang) {
                        stage = 'RIGHT_CONFIRM';
                        stageText = stageText === '🐋 资金底背离' ? '🐋+🌤 双重确认' : '🌤 右侧拐头';
                    } else if (isGoldenNeedle) {
                        stage = 'BOTTOM_STOP';
                        stageText = '⚓️ 极值刹车';
                    }

                    result = { 
                        type: 'DIVER', 
                        advice: obvDivergence ? '💎 资金抄底' : (isPanic ? '💎 恐慌博弈' : '🔹 超跌拐头'), 
                        score: 90 + (30 - rsi) + scoreBoost, 
                        reason: `Bias=${bias.toFixed(1)}% | ${stageText}`,
                        stage,
                        stageText
                    };
                }
            }
        }

        // 2. PULLBACK (Trend Following - Split into L and R)
        else if (currentPrice > ma60Val && slope > p.pullbackL.slopeMin) {
            
            // [Step 1: Impulse Check] Ensure active Main Force
            let maxP = -Infinity;
            let minP = Infinity;
            const impulseDays = p.pullbackL.impulseDays; 
            const startCheck = Math.max(0, idx - impulseDays);
            
            for(let k = startCheck; k < idx; k++) {
                if(closes[k] > maxP) maxP = closes[k];
                if(closes[k] < minP) minP = closes[k];
            }
            
            if (maxP > minP * (1 + p.pullbackL.impulseMin)) {
                
                // [Step 2: Retrace Check]
                const retrace = (maxP - currentPrice) / (maxP - minP);
                
                if (retrace > 0.10 && retrace < p.pullbackL.retraceMax) {

                    // [Step 3: Dynamic Support Check]
                    const checkSupport = (ma: number, maSeries: number[]) => {
                        const dist = Math.abs(currentPrice - ma) / ma;
                        const maSlope = (ma - maSeries[idx-5]) / maSeries[idx-5];
                        return { hit: dist <= 0.015, validSlope: maSlope >= -0.001 };
                    };

                    const sup20 = checkSupport(ma20Val, sma20);
                    const sup30 = checkSupport(ma30Val, sma30);
                    const sup60 = checkSupport(ma60Val, sma60);

                    const onValidSupport = (sup20.hit && sup20.validSlope) || 
                                           (sup30.hit && sup30.validSlope) || 
                                           (sup60.hit && sup60.validSlope);

                    const hist = macd.hist[idx];
                    const prevHist = macd.hist[idx-1];
                    const jVal = kdj.j[idx];
                    const prevJ = kdj.j[idx-1];
                    const isBigYin = currentPrice < openPrice && bodySize > 0.025 && lowerShadowPct < 0.5;
                    const isObvHealthy = obvSlope > -0.015;

                    // --- PULLBACK-L: Left Side (Extreme Shrink, Support, Weak Momentum OK) ---
                    if (onValidSupport) {
                        const isShrinkingL = volRatio < p.pullbackL.volMax;
                        const kdjLowL = jVal < 30; // Relaxed: just low, doesn't need to turn up
                        const macdNotCrashingL = hist > prevHist || hist > -0.1; // Relaxed: not accelerating down

                        if (isShrinkingL && kdjLowL && macdNotCrashingL && !isBigYin && isObvHealthy) {
                            let extraTag = '';
                            if (lowerShadowPct > bodySize * 1.5) extraTag = ' | 🏷️金针';
                            
                            result = {
                                type: 'PULLBACK_L',
                                advice: '🔥 左侧:缩量企稳',
                                score: 80 + (1 - volRatio) * 15,
                                reason: `精准回踩 | 极致缩量${volRatio.toFixed(2)}${extraTag}`,
                                stage: 'SUPPORT',
                                stageText: '🛡️ 支撑企稳'
                            };
                        }
                    }

                    // --- PULLBACK-R: Right Side (Volume Expansion, Momentum Up) ---
                    // If not already matched as L, try R
                    if (!result) {
                        // Support check is looser for R: just needs to be above MA20 or breaking MA5
                        const aboveMa20 = currentPrice > ma20Val;
                        const breakingMa5 = currentPrice > sma5[idx] && closes[idx-1] <= sma5[idx-1];
                        
                        if (aboveMa20 || breakingMa5) {
                            const isExpandingR = volRatio > p.pullbackR.volMin;
                            const macdImprovingR = hist > prevHist;
                            const kdjTurnR = jVal > prevJ;
                            const isStrongYangR = isYang && bodySize > 0.01;

                            if (isExpandingR && macdImprovingR && kdjTurnR && isStrongYangR && isObvHealthy) {
                                let extraTag = '';
                                if (currentPrice > highs[idx-1]) extraTag += ' | 🌤反包';

                                result = {
                                    type: 'PULLBACK_R',
                                    advice: '🚀 右侧:放量确认',
                                    score: 85 + (volRatio - 1) * 10 + (hist > 0 ? 5 : 0),
                                    reason: `动能向上 | 放量${volRatio.toFixed(2)}${extraTag}`,
                                    stage: 'TURN_UP',
                                    stageText: '↩️ 右侧拐头'
                                };
                            }
                        }
                    }
                }
            }
        }

        // 3. BREAKOUT (Momentum - Keep Existing Pro Logic)
        else {
            // [Pre-calc] Find high point and OBV high point in last 19 days
            let high19_prev = -Infinity;
            let obvHigh19_prev = -Infinity;
            const startCheck = Math.max(0, idx - 19);
            for (let k = startCheck; k < idx; k++) {
                if (highs[k] > high19_prev) high19_prev = highs[k];
                if (obvArr[k] > obvHigh19_prev) obvHigh19_prev = obvArr[k];
            }

            if (currentPrice > high19_prev) {
                 // [Rule 1] K-Line: 3% ~ 7%, Yang
                 const stockChangePct = ((currentPrice - closes[idx-1]) / closes[idx-1]) * 100;
                 const isKLineValid = stockChangePct >= 3.0 && stockChangePct <= 7.0 && isYang;

                 // [Rule 2] Trend: MA5 > MA10 > MA20
                 const ma5 = sma5[idx];
                 const ma10 = sma10[idx];
                 const isTrendAligned = ma5 > ma10 && ma10 > ma20Val;

                 // [Rule 3] Bollinger Position: Riding the Upper Band (0.98 - 1.05)
                 const bollUpper = ma20Val + 2 * stdVal;
                 const distUpperRatio = currentPrice / bollUpper;
                 const isBandWalking = distUpperRatio >= 0.98 && distUpperRatio <= 1.05;

                 // [Rule 4] Volume: Moderate Expansion (1.4x < Vol < 3.0x)
                 const isVolValid = volRatio > p.breakout.volMin && volRatio < 3.0;

                 // [Rule 5] Strong Close (CLV)
                 const dailyRange = highs[idx] - lows[idx];
                 const closePosition = dailyRange === 0 ? 1.0 : (currentPrice - lows[idx]) / dailyRange;
                 const isStrongClose = closePosition > 0.75;

                 // [Rule 6] OBV Confirmation (New High OR Trend Up)
                 const isObvNewHigh = obv > obvHigh19_prev;
                 const isObvSlopeUp = obvSlope > 0;
                 const obvConfirm = isObvNewHigh || isObvSlopeUp;

                 if (isKLineValid && isTrendAligned && isBandWalking && isVolValid && isStrongClose && obvConfirm) {
                     let isValid = true;
                     if (p.breakout.minTurnover && turnover < p.breakout.minTurnover) isValid = false;
                     if (p.breakout.maxTurnover && turnover > p.breakout.maxTurnover) isValid = false;

                     if (isValid) {
                         const distFromBreakout = (currentPrice - high19_prev) / high19_prev;
                         let stage: StockStage = 'MID';
                         let stageText = '🌊 趋势主升';

                         if (distFromBreakout < 0.05 && rsi < 75) {
                             stage = 'EARLY';
                             stageText = '🚀 突破起步';
                         } else if (bias > 15 || rsi > 80) {
                             stage = 'LATE';
                             stageText = '⚠️ 鱼尾/末端';
                         }

                         result = {
                             type: 'BREAKOUT',
                             advice: stage === 'EARLY' ? '🚀 强力突破' : (stage === 'MID' ? '🌊 趋势主升' : '⚠️ 高位突破'),
                             score: stage === 'EARLY' ? 95 : (stage === 'MID' ? 85 : 60),
                             reason: `新高 | 3-7%中阳 | 骑线 | ${stageText}`,
                             stage,
                             stageText
                         };
                     }
                 }
            }
        }

        // -----------------------------------------------------------
        // RVR 严苛滤网区 (Strict RVR Filter)
        // -----------------------------------------------------------
        if (result) {
            const volInfo = `V=${volRatio.toFixed(2)}|RVR=${rvr.toFixed(2)}`;

            // 1. PULLBACK_L: 必须真缩量 (RVR < 0.95)
            if (result.type === 'PULLBACK_L') {
                const limit = p.pullbackL.maxRVR ?? 0.95;
                if (rvr > limit) return null; 
                result.reason += ` | ${volInfo}`;
            }

            // 1.5 PULLBACK_R: 必须真放量 (RVR > 1.0)
            if (result.type === 'PULLBACK_R') {
                const limit = p.pullbackR.minRVR ?? 1.0;
                if (rvr < limit) return null; 
                result.reason += ` | ${volInfo}`;
            }

            // 2. BREAKOUT: 必须真强势
            if (result.type === 'BREAKOUT') {
                const limit = p.breakout.minRVR ?? 0.85; 
                if (rvr < limit) return null;
                result.reason = result.reason.replace('新高', `新高(${volInfo})`);
            }

            // 3. DIVER: 分情况讨论
            if (result.type === 'DIVER') {
                const isPanicType = result.advice.includes('恐慌') || result.advice.includes('资金抄底');
                
                if (isPanicType) {
                    const limit = p.diver.panicRVR ?? 0.9;
                    if (rvr < limit) return null; 
                } else {
                    const limit = p.diver.stableRVR ?? 0.4;
                    if (volRatio > 0.8 && rvr > 1.0) return null; 
                    if (rvr < limit) return null; 
                }
                
                result.reason += ` | ${volInfo}`;
            }
        }

        return result;
    }
}
