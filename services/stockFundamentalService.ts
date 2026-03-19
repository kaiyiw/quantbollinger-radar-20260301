
/**
 * STOCK FUNDAMENTAL SERVICE
 * Fetches structured data from EastMoney Snapshot APIs (CORS Friendly).
 */

// Helper: Convert 'sh600519' to '1.600519' (SH) or '0.000001' (SZ) for Push2 API
const toSecId = (code: string): string => {
    let cleanCode = code.replace(/[a-zA-Z]/g, '');
    if (code.startsWith('sh') || code.startsWith('6')) return `1.${cleanCode}`;
    return `0.${cleanCode}`; // SZ or BJ
};

interface FinancialData {
    pe_ttm: string;
    pb: string;
    total_cap: string; // 总市值
    flow_cap: string;  // 流通市值
    roe: string;       // ROE (Estimated or Latest)
    price: string;
    name: string;
    industry: string; // v9.37 Added
}

export interface DeepResearchResult {
    finance: FinancialData;
    rawText: string; 
    webLink: string;
}

// Fetch Snapshot Data from Push2
const fetchSnapshot = async (code: string): Promise<FinancialData> => {
    const secId = toSecId(code);
    // f57: Code, f58: Name, f43: Price, f162: PE(TTM), f167: PB, f116: Total Cap, f117: Flow Cap, f173: ROE, f100: Industry
    const url = `https://push2.eastmoney.com/api/qt/stock/get?invt=2&fltt=2&fields=f57,f58,f43,f162,f167,f116,f117,f173,f100&secid=${secId}`;
    
    try {
        const res = await fetch(url);
        const json = await res.json();
        const data = json?.data;
        
        if (!data) return { pe_ttm:'-', pb:'-', total_cap:'-', flow_cap:'-', roe:'-', price:'-', name:'-', industry:'-' };

        const formatCap = (val: number) => {
            if (!val) return '-';
            return (val / 100000000).toFixed(2) + '亿';
        };

        return {
            pe_ttm: data.f162 !== '-' ? data.f162 : '-',
            pb: data.f167 !== '-' ? data.f167 : '-',
            total_cap: formatCap(data.f116),
            flow_cap: formatCap(data.f117),
            roe: data.f173 !== '-' ? data.f173 + '%' : '-',
            price: data.f43,
            name: data.f58,
            industry: data.f100 || '未知'
        };
    } catch (e) {
        console.warn("Snapshot Fetch Error:", e);
        return { pe_ttm:'-', pb:'-', total_cap:'-', flow_cap:'-', roe:'-', price:'-', name:'-', industry:'-' };
    }
};

export const runFundamentalCheck = async (code: string, name: string): Promise<DeepResearchResult> => {
    
    const finance = await fetchSnapshot(code);
    
    // Direct link to F10 page (works on all devices)
    const f10Link = `https://f10.eastmoney.com/f10_v2/CompanySurvey.aspx?code=${code}`;

    // Construct raw text for AI context
    const rawText = `
    股票: ${finance.name} (${code})
    行业: ${finance.industry}
    价格: ${finance.price}
    
    [核心估值]
    市盈率(TTM): ${finance.pe_ttm}
    市净率(PB): ${finance.pb}
    ROE: ${finance.roe}
    
    [市值规模]
    总市值: ${finance.total_cap}
    流通值: ${finance.flow_cap}
    `;

    return { 
        finance, 
        rawText,
        webLink: f10Link
    };
};

export const formatResearchReport = (data: DeepResearchResult): string => {
    const { finance, webLink } = data;
    
    // Evaluation Logic
    let peEval = '中性';
    const pe = parseFloat(finance.pe_ttm);
    if (pe > 0 && pe < 20) peEval = '💰 低估';
    else if (pe > 60) peEval = '⚠️ 高估';
    else if (pe < 0) peEval = '📉 亏损';

    let roeEval = '-';
    const roe = parseFloat(finance.roe);
    if (roe > 15) roeEval = '🔥 优秀';
    else if (roe < 5) roeEval = '🧊 较差';

    return `### 📊 核心估值快照 (实时)

| 指标 | 数值 | 评价 |
| :--- | :--- | :--- |
| **所属行业** | ${finance.industry} | - |
| **市盈率** | ${finance.pe_ttm} | ${peEval} |
| **市净率** | ${finance.pb} | - |
| **ROE** | ${finance.roe} | ${roeEval} |
| **总市值** | ${finance.total_cap} | - |
| **流通值** | ${finance.flow_cap} | - |

> 💡 **提示**: 想要查看详细的主营业务描述、主要股东、以及最新的利空公告，请点击下方链接直达F10页面。

👉 **[🔗 点击查看东方财富 F10 深度档案](${webLink})** 
`;
};
