// clasele de actualitate, aceleasi valori ca freshness_class din backend
export type FreshnessClass = 'confirmat' | 'recent' | 'incert' | 'lipsa' | 'necunoscut';

// clasele cu stoc, dupa care se poate filtra
export type InStockFreshness = Extract<FreshnessClass, 'confirmat' | 'recent' | 'incert'>;

export interface FreshnessInfo {
    label: string;
    description: string;
    color: string;
}

// culorile din documentatie, folosite si de marcajele de pe harta
export const FRESHNESS: Record<FreshnessClass, FreshnessInfo> = {
    confirmat: { label: 'Confirmat', description: 'sub 2 ore', color: '#1b5e20' },
    recent: { label: 'Recent', description: '2-12 ore', color: '#66bb6a' },
    incert: { label: 'Incert', description: 'peste 12 ore', color: '#fbc02d' },
    lipsa: { label: 'Lipsa', description: 'raportat fara stoc', color: '#d32f2f' },
    necunoscut: { label: 'Fara date', description: 'niciun raport', color: '#9e9e9e' },
};

export const IN_STOCK_FRESHNESS: readonly InStockFreshness[] = ['confirmat', 'recent', 'incert'];