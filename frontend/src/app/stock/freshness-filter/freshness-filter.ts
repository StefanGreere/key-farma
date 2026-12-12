import { Component, model } from '@angular/core';

import { FRESHNESS, IN_STOCK_FRESHNESS, InStockFreshness } from '../freshness';

@Component({
    selector: 'app-freshness-filter',
    templateUrl: './freshness-filter.html',
    styleUrl: './freshness-filter.css',
})
export class FreshnessFilter {
    // clasele afisate pe harta, legate in ambele sensuri cu parintele: [(selected)]
    readonly selected = model.required<InStockFreshness[]>();

    protected readonly options = IN_STOCK_FRESHNESS.map((value) => ({ value, ...FRESHNESS[value] }));

    protected isActive(value: InStockFreshness): boolean {
        return this.selected().includes(value);
    }

    // ultimul filtru activ nu poate fi oprit
    protected isLocked(value: InStockFreshness): boolean {
        return this.isActive(value) && this.selected().length === 1;
    }

    protected toggle(value: InStockFreshness): void {
        if (this.isLocked(value)) {
            return;
        }
        const next = this.isActive(value)
            ? this.selected().filter((item) => item !== value)
            : [...this.selected(), value];
        // pastram ordinea fixa confirmat, recent, incert
        this.selected.set(IN_STOCK_FRESHNESS.filter((item) => next.includes(item)));
    }
}