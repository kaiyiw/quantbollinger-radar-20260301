
import { GoogleGenAI } from "@google/genai";
import type { Chat, Content } from "@google/genai";
import { StockResult, MarketStatus } from "../types";
import { fetchWeeklyDataForAI } from "./realStockEngine";

// Cache for chat histories
export const chatMessageCache = new Map<string, any[]>();

export const clearChatCache = () => {
  chatMessageCache.clear();
};

export const clearStockChat = (code: string) => {
  chatMessageCache.delete(code);
};

export const runDeepResearch = async (query: string) => {
    // Uses the search capability of the model or tools if configured
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await client.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: query,
        config: {
            tools: [{ googleSearch: {} }]
        }
    });
    return response.text || "No research result available.";
};

export const startStockChat = async (stock: StockResult, history: Content[] = [], marketStatus?: MarketStatus) => {
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    
    // Prepare dynamic data context
    const turnoverDisplay = (stock.turnoverRate !== undefined && stock.turnoverRate !== null) 
        ? `${stock.turnoverRate}%` 
        : 'N/A (无流通股本数据)';

    const adviceContext = `
    **策略信号**:
    - 策略类型: ${stock.strategyType || '未分类'}
    - 建议操作: ${stock.actionAdvice}
    - 核心理由: ${stock.adviceReason}
    `;

    // Fetch weekly data if available
    let weeklyContext = "";
    try {
        weeklyContext = await fetchWeeklyDataForAI(stock.code);
    } catch(e) {
        weeklyContext = "*(周线数据暂不可用)*";
    }

    // --- Daily History Context (Last 30 Days) ---
    let dailyHistoryContext = "*(无近期日线数据)*";
    if (stock.recentCandles && stock.recentCandles.length > 0) {
        const last30 = stock.recentCandles.slice(-30).reverse(); // Newest first
        
        // 构建更丰富的表头
        // 缩写说明: TR=换手, VR=量比, B%=Bias, Dev=布林位置
        const header = `| 日期 | 收盘 | 涨跌% | TR% | VR | MACD | RSI | K/D/J | OBV | ATR | Bias | Dev |`;
        const divider = `| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |`;
        
        const rows = last30.map(c => 
            `| ${c.date.slice(5)} | ${c.close} | ${c.changePct > 0 ? '+' : ''}${c.changePct.toFixed(1)} | ${c.turnover} | ${c.volRatio} | ${c.macd_hist.toFixed(2)} | ${c.rsi.toFixed(0)} | ${c.kdj_k.toFixed(0)}/${c.kdj_d.toFixed(0)}/${c.kdj_j.toFixed(0)} | ${c.obv} | ${c.atr} | ${c.bias} | ${c.bollDev} |`
        ).join('\n');
        
        dailyHistoryContext = `
**[近30日核心指标全景]**:
${header}
${divider}
${rows}
        `;
    }

    // --- Volume Analysis Context (RVR) ---
    let volumeContext = "";
    if (stock.relativeVolRatio !== undefined) {
        const rvr = stock.relativeVolRatio;
        const boardVR = stock.boardVolRatio;
        const boardName = stock.boardName || "相关板块";
        
        let rvrDesc = "同步";
        if (rvr > 1.2) rvrDesc = "强势放量";
        else if (rvr < 0.8) rvrDesc = "相对缩量";
        
        volumeContext = `
  **【量能环境与相对强度 (Volume Context)】**:
  1. **绝对量能**:
     - 个股今日量比: **${stock.volumeRatio}x**
     - 换手率: ${turnoverDisplay} (若>20%需警惕高潮出货，若<1%为极致锁仓)
  2. **环境参考 (锚定: ${boardName})**:
     - 板块今日量比: **${boardVR?.toFixed(2)}x**
  3. **相对强度因子 (RVR)**:
     - 计算公式: 个股量比 / 板块量比
     - **RVR数值**: **${rvr.toFixed(2)}** (${rvrDesc})
     *提示: 若RVR < 0.6 且板块放量，可能是主力刻意锁仓或被边缘化；若RVR > 1.5 且板块缩量，可能是主力逆势抢筹。*
        `;
    }

    // --- Market Board Context (OHLC) ---
    let boardContext = "";
    if (marketStatus) {
        let targetIndex = marketStatus.sh; // Default
        if (stock.code.startsWith('sz30')) targetIndex = marketStatus.sz;
        else if (stock.code.startsWith('sh68')) targetIndex = marketStatus.kc;
        
        boardContext = `
  **【所属板块当日行情 (${targetIndex.name})】**:
  - 当前点位: ${targetIndex.current}
  - 涨跌幅: ${targetIndex.changePct.toFixed(2)}%
  - 均线状态: ${targetIndex.isAboveMa20 ? '站上MA20' : '跌破MA20'}
  - 市场阶段: ${targetIndex.regime || '震荡'}
        `;
    }

    const technicalContext = `
  **当前实时数据快照**:
  - **代码**: ${stock.code} (${stock.name})
  - **行业**: ${stock.industry || "未分类"}
  - **当前价格**: ${stock.price}
  - **涨跌幅**: ${stock.changePct.toFixed(2)}%
  
  ${boardContext}

  ${volumeContext}

  **资金与趋势 (Trend & Money)**:
  - **OBV能量潮**: ${stock.obvTrend === 'UP' ? '多头趋势 (资金在流入)' : '空头/震荡 (资金在流出)'}
  - **OBV斜率**: ${stock.obvSlope} (正值代表量价配合，负值代表背离)
  - **均线斜率 (Slope)**: ${stock.slope}%
  
  **核心指标**:
  - **RSI (6)**: ${stock.rsi}
  - **乖离率 (Bias)**: ${stock.bias}%
  - **MACD Hist**: ${stock.macd_hist}
  - **ATR (14)**: ${stock.atr}
  - **布林偏离度**: ${stock.deviationPct}%
  
  ${dailyHistoryContext}

  ${weeklyContext}

  ${adviceContext}

  **历史关键点**:
  ${stock.diagnostic?.impulseHigh ? `- **波段前高**: ${stock.diagnostic.impulseHigh.price} (${stock.diagnostic.impulseHigh.date})` : ''}
  ${stock.diagnostic?.platformHigh ? `- **平台高点**: ${stock.diagnostic.platformHigh.price} (${stock.diagnostic.platformHigh.date})` : ''}
  `;

    // CRITICAL FIX: technicalContext MUST be embedded into the system instruction
    const systemInstruction = `
    你是一位顶级游资操盘手，擅长A股短线博弈。
    你的风格：犀利、果断、看重“势”与“量”。

    以下是该标的【${stock.name}】的实时数据快照与技术指标：
    ================================================
    ${technicalContext}
    ================================================

    请基于以上完整数据，对【${stock.name}】进行战术推演。
    
    重点关注：
    1. **量价配合 (关键)**：请结合 **RVR (相对量比)** 以及 **近30日量能走势** 分析。它是“主力锁仓”还是“没人玩”？是“逆势抢筹”还是“随波逐流”？
    2. **板块联动**：该股相对于所属指数（${marketStatus ? (stock.code.startsWith('sz30')?'创业板':(stock.code.startsWith('sh68')?'科创板':'大盘')) : '大盘'}）是显强还是显弱？
    3. 筹码状态：换手率是否健康？OBV是否背离？
    4. 情绪周期：当前是在启动期、发酵期还是衰退期？
    
    请用简练的实战语言回答，拒绝废话。
    `;

    const chat = client.chats.create({
        model: 'gemini-3.1-pro-preview',
        history: history,
        config: {
            systemInstruction: systemInstruction,
        }
    });

    return { chat, context: technicalContext };
};

export const startMarketChat = async () => {
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    // This is initialized without history usually, context is passed in the first message prompt in MarketAnalysisModal
    const chat = client.chats.create({
        model: 'gemini-3.1-pro-preview',
        config: {
            systemInstruction: "你是一位宏观策略分析师，擅长结合技术面与市场情绪进行大盘推演。"
        }
    });
    return { chat, context: "Market Chat Initialized" };
};
