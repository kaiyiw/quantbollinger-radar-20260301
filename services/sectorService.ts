
import { SectorInfo } from '../types';

// EastMoney Push2 API for Industry Plates (BK)
// Increased pz to 500 to ensure we capture ALL sectors (Industry + Concept)
// fs=m:90+t:2+f:!50 -> Industry Plates
const SECTOR_RANK_URL = 'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=500&po=1&np=1&ut=bd1d9ddb04089700cf9c27f6f7426281&fltt=2&invt=2&fid=f3&fs=m:90+t:2+f:!50&fields=f12,f14,f3,f128,f136';

let cachedSectors: SectorInfo[] = [];
let lastFetchTime = 0;
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour cache (Aligned with scan session)

export const fetchSectorRankings = async (forceRefresh = false): Promise<SectorInfo[]> => {
    const now = Date.now();
    // Use cache if available, fresh enough, and not forced to refresh
    if (!forceRefresh && cachedSectors.length > 0 && now - lastFetchTime < CACHE_DURATION) {
        return cachedSectors;
    }

    try {
        const res = await fetch(SECTOR_RANK_URL);
        const json = await res.json();
        const list = json?.data?.diff;

        if (!list || !Array.isArray(list)) return [];

        const sectors: SectorInfo[] = list.map((item: any) => ({
            name: item.f14,
            changePct: item.f3,
            leadStockName: item.f128,
            leadStockChange: item.f136
        }));

        cachedSectors = sectors;
        lastFetchTime = now;
        return sectors;
    } catch (e) {
        console.warn("Sector Fetch Error:", e);
        // Fallback to cache if network fails, even if stale
        return cachedSectors.length > 0 ? cachedSectors : [];
    }
};

// Helper: Remove noise words for fuzzy matching
const normalizeName = (name: string): string => {
    return name.replace(/板块|概念|行业|指数/g, '').trim();
};

export const getSectorPerformance = async (industryName: string): Promise<SectorInfo | null> => {
    if (!industryName || industryName === '未知' || industryName === '未分类') return null;

    // Default fetch (uses cache if valid)
    const sectors = await fetchSectorRankings();
    
    // 1. Exact Match
    let match = sectors.find(s => s.name === industryName);
    
    // 2. Fuzzy Match (Smart Contains)
    if (!match) {
        const cleanIndustry = normalizeName(industryName);
        match = sectors.find(s => {
            const cleanSector = normalizeName(s.name);
            // Check bidirectional containment
            // e.g. Ind="半导体" vs Sec="半导体及元件" -> Match
            // e.g. Ind="小金属" vs Sec="有色金属" -> No Match (Correct)
            // e.g. Ind="软件开发" vs Sec="软件服务" -> Partial? Maybe not.
            return cleanSector.includes(cleanIndustry) || cleanIndustry.includes(cleanSector);
        });
    }

    // 3. Last Resort: First 2 chars match (Very loose, for things like "汽车整车" vs "汽车")
    if (!match && industryName.length >= 2) {
        const shortName = industryName.substring(0, 2);
        match = sectors.find(s => s.name.startsWith(shortName));
    }

    return match || null;
};
