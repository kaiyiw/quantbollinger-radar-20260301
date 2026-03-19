
import { StockResult, BacktestResult } from '../types';

// Helper to generate random numbers
const random = (min: number, max: number) => Math.random() * (max - min) + min;
const INDUSTRIES = ['半导体', '白酒', '新能源', '医药生物', '银行', '证券', '军工', '房地产', '人工智能', '消费电子', '光伏设备', '汽车整车'];
const PREFIX_2_CHAR = ['东方', '中信', '华夏', '长城', '招商', '平安', '万科', '紫光', '比亚', '宁德', '隆基', '贵州', '五粮', '恒瑞', '迈瑞'];
const PREFIX_1_CHAR = ['中', '华', '国', '天', '金', '安', '福', '瑞', '恒', '泰', '苏', '浙', '京', '沪'];
const MIDDLE_CHAR = ['威', '联', '通', '智', '能', '源', '创', '科', '技', '发', '展'];
const SUFFIX = ['科技', '股份', '电子', '药业', '发展', '银行', '证券', '重工', '能源', '精密', '医疗', '智能', '特钢', '通信'];

const generateName = () => {
  const r = Math.random();
  if (r > 0.6) return `${PREFIX_2_CHAR[Math.floor(Math.random()*PREFIX_2_CHAR.length)]}${SUFFIX[Math.floor(Math.random()*SUFFIX.length)]}`;
  else if (r > 0.3) return `${PREFIX_1_CHAR[Math.floor(Math.random()*PREFIX_1_CHAR.length)]}${MIDDLE_CHAR[Math.floor(Math.random()*MIDDLE_CHAR.length)]}${SUFFIX[Math.floor(Math.random()*SUFFIX.length)]}`;
  else return `${PREFIX_2_CHAR[Math.floor(Math.random()*PREFIX_2_CHAR.length)]}控股`;
};

const generateCode = (index: number) => {
  const prefix = Math.random() > 0.5 ? '60' : (Math.random() > 0.5 ? '00' : '30');
  const suffix = String(Math.floor(Math.random() * 9999)).padStart(4, '0');
  return `${prefix}${suffix}`;
};

export const generateStockData = (index: number): StockResult | null => {
  const isMatch = Math.random() < 0.05; 
  if (!isMatch) return null;

  const currentPrice = random(5, 100);
  const midBand = currentPrice * random(1.1, 1.3);
  const stdDev = currentPrice * random(0.02, 0.05);
  const lowerBand = midBand - (2 * stdDev);
  const upperBand = midBand + (2 * stdDev);
  
  let finalPrice = lowerBand * random(0.95, 1.05); 
  const open = finalPrice * random(0.95, 1.05);
  const changePct = random(-9, 9);

  // v9.40 Mock OHLC & Vol & MAs
  const high = Math.max(open, finalPrice) * random(1.0, 1.02);
  const low = Math.min(open, finalPrice) * random(0.98, 1.0);
  const volume = Math.floor(random(50000, 5000000));
  
  const ma5 = finalPrice * random(0.98, 1.02);
  const ma10 = finalPrice * random(0.95, 1.05);
  const ma20 = midBand;
  const ma30 = midBand * random(0.98, 1.02);
  const ma60 = midBand * random(0.95, 1.05);

  const deviationPct = ((lowerBand - finalPrice) / lowerBand) * 100;
  const rsi = random(6, 35);
  const cci = random(-250, 50); // v6
  const slope = random(-0.02, 0.02);
  const lowerBandSlope = random(-0.03, 0.01);
  const volumeRatio = random(0.5, 4.0);
  const kdj_k = random(10, 40);
  const kdj_d = random(10, 40);
  const kdj_j = 3 * kdj_k - 2 * kdj_d;
  const shadowPct = random(0, 3.0);
  const bias = random(-18, -5); 
  
  const atr = finalPrice * random(0.01, 0.05);
  const macd_dif = random(-1, 1);
  const macd_dea = random(-1, 1);
  const macd_hist = 2 * (macd_dif - macd_dea);
  const prevMacdHist = macd_hist * random(0.8, 1.2); 
  
  const tags: string[] = [];
  if (shadowPct > 2.0) tags.push("金针探底");
  if (volumeRatio > 1.8) tags.push("倍量抢筹");
  if (volumeRatio < 0.7) tags.push("地量");
  if (bias < -12) tags.push("深度乖离");
  if (cci < -200) tags.push("CCI深坑");

  let actionAdvice = "👀 蓄势观察";
  let adviceReason = "观察期";

  // v6.0 Mock Logic
  if (bias < -13 && rsi < 25) {
      actionAdvice = "⬅️ 左侧:深海 (Deep Dive)";
      adviceReason = `Bias24=${bias.toFixed(1)}% 深跌豁免`;
  } else if (cci > -100 && bias > -10 && volumeRatio > 1.2) {
      actionAdvice = "➡️ 右侧:企稳 (Recovery)";
      adviceReason = "CCI爬坑 + 趋势修复";
  }

  // Simulate missing future data (nulls)
  const isRecent = Math.random() > 0.7;

  const backtest: BacktestResult = {
      t1_return: parseFloat(random(-2, 5).toFixed(2)),
      t2_return: parseFloat(random(-3, 6).toFixed(2)),
      t3_return: parseFloat(random(-4, 8).toFixed(2)),
      t5_return: isRecent ? null : parseFloat(random(-5, 10).toFixed(2)),
      max_return: parseFloat(random(2, 10).toFixed(2)),
      min_return: parseFloat(random(-3, 0).toFixed(2)),
      outcome: Math.random() > 0.4 ? 'WIN' : 'LOSS',
      final_close_return: parseFloat(random(-2, 8).toFixed(2)),
      days_to_result: Math.floor(random(1, 5))
  };

  return {
    code: generateCode(index),
    name: generateName(),
    price: parseFloat(finalPrice.toFixed(2)),
    open: parseFloat(open.toFixed(2)),
    // Added fields
    high: parseFloat(high.toFixed(2)),
    low: parseFloat(low.toFixed(2)),
    volume,
    changePct: parseFloat(changePct.toFixed(2)),
    ma5: parseFloat(ma5.toFixed(2)),
    ma10: parseFloat(ma10.toFixed(2)),
    ma20: parseFloat(ma20.toFixed(2)),
    ma30: parseFloat(ma30.toFixed(2)),
    ma60: parseFloat(ma60.toFixed(2)),
    
    bollUpper: parseFloat(upperBand.toFixed(2)),
    bollMid: parseFloat(midBand.toFixed(2)),
    bollLower: parseFloat(lowerBand.toFixed(2)),
    rsi: parseFloat(rsi.toFixed(2)),
    kdj_k: parseFloat(kdj_k.toFixed(2)),
    kdj_d: parseFloat(kdj_d.toFixed(2)),
    kdj_j: parseFloat(kdj_j.toFixed(2)),
    bias: parseFloat(bias.toFixed(2)),
    cci: parseFloat(cci.toFixed(2)), // v6
    atr: parseFloat(atr.toFixed(2)),
    macd_dif: parseFloat(macd_dif.toFixed(3)),
    macd_dea: parseFloat(macd_dea.toFixed(3)),
    macd_hist: parseFloat(macd_hist.toFixed(3)),
    shadowPct: parseFloat(shadowPct.toFixed(2)),
    deviationPct: parseFloat(deviationPct.toFixed(2)),
    slope: parseFloat((slope * 100).toFixed(2)),
    lowerBandSlope: parseFloat((lowerBandSlope * 100).toFixed(2)),
    volumeRatio: parseFloat(volumeRatio.toFixed(2)),
    tags: tags.slice(0, 3),
    actionAdvice,
    adviceReason,
    industry: INDUSTRIES[Math.floor(Math.random() * INDUSTRIES.length)],
    scanDate: new Date().toISOString().split('T')[0],
    backtest
  };
};

export const TOTAL_MARKET_SIZE = 5300;
