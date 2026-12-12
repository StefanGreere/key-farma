import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AuthService } from '../../auth/auth.service';
import { MedicationSearch } from '../../medications/medication-search/medication-search';
import { Medication, medicationLabel } from '../../medications/medication.models';
import { Pharmacy, PharmacyStock } from '../../pharmacies/pharmacy.models';
import { FRESHNESS } from '../../stock/freshness';
import { StockStatus } from '../../stock/stock-report.service';
import { formatTimeAgo } from '../../stock/time-ago';
import { PharmacyStockService, StockUpdateItem, StockUpdateResult } from '../pharmacy-stock.service';

// un rand din tabel: medicamentul si starea lui de pe server (null = adaugat acum, fara rapoarte)
interface PanelRow {
    medication: Medication;
    stock: PharmacyStock | null;
}

type LoadState = 'loading' | 'ready' | 'error';

@Component({
    selector: 'app-pharmacist-panel',
    imports: [RouterLink, MedicationSearch],
    templateUrl: './pharmacist-panel.html',
    styleUrl: './pharmacist-panel.css',
})
export class PharmacistPanel {
    private readonly auth = inject(AuthService);
    private readonly service = inject(PharmacyStockService);

    protected readonly pharmacyId = this.auth.user()?.pharmacy_id ?? null;
    protected readonly pharmacy = signal<Pharmacy | null>(null);
    protected readonly rows = signal<PanelRow[]>([]);
    // statusul ales pe fiecare rand, inca nesalvat
    protected readonly choices = signal<ReadonlyMap<number, StockStatus>>(new Map());

    protected readonly loadState = signal<LoadState>('loading');
    protected readonly loadError = signal<string | null>(null);
    protected readonly saving = signal(false);
    protected readonly saveError = signal<string | null>(null);
    protected readonly saveResult = signal<{ saved: number; skipped: string[] } | null>(null);
    protected readonly notice = signal<string | null>(null);

    protected readonly freshness = FRESHNESS;
    protected readonly medicationLabel = medicationLabel;
    protected readonly formatTimeAgo = formatTimeAgo;

    // randurile care trebuie trimise: status ales diferit de cel de pe server, sau rand nou
    protected readonly pending = computed<StockUpdateItem[]>(() => {
        const choices = this.choices();
        return this.rows()
            .filter((row) => {
                const chosen = choices.get(row.medication.id);
                return chosen !== undefined && (row.stock === null || chosen !== row.stock.status);
            })
            .map((row) => ({ medication_id: row.medication.id, status: choices.get(row.medication.id)! }));
    });

    constructor() {
        this.load();
    }

    protected statusOf(row: PanelRow): StockStatus | null {
        return this.choices().get(row.medication.id) ?? row.stock?.status ?? null;
    }

    protected isChanged(row: PanelRow): boolean {
        return this.pending().some((item) => item.medication_id === row.medication.id);
    }

    protected choose(row: PanelRow, status: StockStatus): void {
        this.saveResult.set(null);
        this.choices.update((choices) => new Map(choices).set(row.medication.id, status));
    }

    protected addMedication(medication: Medication | null): void {
        if (!medication) {
            return;
        }
        if (this.rows().some((row) => row.medication.id === medication.id)) {
            this.notice.set(`${medicationLabel(medication)} este deja in tabel.`);
            return;
        }
        this.notice.set(null);
        this.rows.update((rows) => [...rows, { medication, stock: null }]);
        this.choose({ medication, stock: null }, 'in_stoc');
    }

    // renunta la modificari: scoate randurile noi si revine la statusurile de pe server
    protected discard(): void {
        this.choices.set(new Map());
        this.rows.update((rows) => rows.filter((row) => row.stock !== null));
        this.notice.set(null);
        this.saveError.set(null);
    }

    protected save(): void {
        const items = this.pending();
        if (!this.pharmacyId || items.length === 0) {
            return;
        }
        this.saving.set(true);
        this.saveError.set(null);
        this.service.save(this.pharmacyId, items).subscribe({
            next: (result) => {
                this.saving.set(false);
                this.saveResult.set(this.describeResult(result));
                this.choices.set(new Map());
                this.load();
            },
            error: (error: unknown) => {
                this.saving.set(false);
                this.saveError.set(this.describeError(error, 'Modificarile nu au putut fi salvate.'));
            },
        });
    }

    private load(): void {
        if (!this.pharmacyId) {
            this.loadState.set('error');
            this.loadError.set('Contul tau nu este legat de nicio farmacie.');
            return;
        }
        forkJoin({
            pharmacy: this.service.pharmacy(this.pharmacyId),
            stock: this.service.stock(this.pharmacyId),
        }).subscribe({
            next: ({ pharmacy, stock }) => {
                this.pharmacy.set(pharmacy);
                this.rows.set(stock.map(({ medication, ...state }) => ({ medication, stock: state })));
                this.loadState.set('ready');
            },
            error: (error: unknown) => {
                this.loadState.set('error');
                this.loadError.set(this.describeError(error, 'Stocul farmaciei nu a putut fi incarcat.'));
            },
        });
    }

    private describeResult(result: StockUpdateResult): { saved: number; skipped: string[] } {
        const names = new Map(this.rows().map((row) => [row.medication.id, medicationLabel(row.medication)]));
        return {
            saved: result.saved.length,
            skipped: result.skipped.map((item) => `${names.get(item.medication_id) ?? item.medication_id}: ${item.error}`),
        };
    }

    private describeError(error: unknown, fallback: string): string {
        if (error instanceof HttpErrorResponse) {
            if (error.status === 0) {
                return 'Serverul nu raspunde. Incearca mai tarziu.';
            }
            if (error.status === 401) {
                this.auth.logout();
                return 'Sesiunea a expirat. Autentifica-te din nou.';
            }
            return error.error?.error ?? fallback;
        }
        return fallback;
    }
}
