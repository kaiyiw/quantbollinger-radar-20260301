
import { Strategy } from '../types';
import { V10_Strict } from './strategies/V10_Strict';
import { V10_1_Adaptive } from './strategies/V10_1_Adaptive';
import { V10_1_1_Smart } from './strategies/V10_1_1_Smart';

class StrategyRegistry {
    private strategies: Map<string, Strategy> = new Map();
    private activeStrategyId: string;

    constructor() {
        // Register strategies
        this.register(new V10_Strict());
        this.register(new V10_1_Adaptive());
        this.register(new V10_1_1_Smart());
        
        // Set V10.1.1 as default active strategy
        this.activeStrategyId = 'v10_1_1_smart';
    }

    register(strategy: Strategy) {
        this.strategies.set(strategy.id, strategy);
    }

    get(id: string): Strategy | undefined {
        return this.strategies.get(id);
    }

    getActive(): Strategy {
        const s = this.strategies.get(this.activeStrategyId);
        if (!s) throw new Error(`Active strategy ${this.activeStrategyId} not found!`);
        return s;
    }

    setActive(id: string) {
        if (this.strategies.has(id)) {
            this.activeStrategyId = id;
        } else {
            console.error(`Strategy ${id} not found.`);
        }
    }

    getList() {
        return Array.from(this.strategies.values()).map(s => ({
            id: s.id,
            name: s.name,
            version: s.version,
            description: s.description
        }));
    }
}

export const strategyRegistry = new StrategyRegistry();
