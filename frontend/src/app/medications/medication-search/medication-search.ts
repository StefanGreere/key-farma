import { Component, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import { Medication, medicationLabel } from '../medication.models';
import { MIN_SEARCH_LENGTH, MedicationService } from '../medication.service';

type SearchStatus = 'idle' | 'loading' | 'done' | 'error';

interface SearchState {
    status: SearchStatus;
    results: Medication[];
}

const DEBOUNCE_MS = 300;

@Component({
    selector: 'app-medication-search',
    templateUrl: './medication-search.html',
    styleUrl: './medication-search.css',
})
export class MedicationSearch {
    private readonly medications = inject(MedicationService);

    // medicamentul ales sau null cand cautarea e stearsa
    readonly medicationSelected = output<Medication | null>();

    protected readonly text = signal('');
    protected readonly status = signal<SearchStatus>('idle');
    protected readonly results = signal<Medication[]>([]);
    protected readonly open = signal(false);
    protected readonly activeIndex = signal(-1);
    protected readonly showList = computed(() => this.open() && this.status() !== 'idle');

    protected readonly label = medicationLabel;
    protected readonly listId = 'medication-search-list';

    private readonly queries = new Subject<string>();
    private selected: Medication | null = null;

    constructor() {
        this.queries
            .pipe(
                map((query) => query.trim()),
                debounceTime(DEBOUNCE_MS),
                distinctUntilChanged(),
                switchMap((query) => this.searchState(query)),
                takeUntilDestroyed(),
            )
            .subscribe(({ status, results }) => {
                this.status.set(status);
                this.results.set(results);
                this.activeIndex.set(-1);
            });
    }

    protected onInput(value: string): void {
        this.text.set(value);
        this.open.set(true);
        if (this.selected) {
            this.selected = null;
            this.medicationSelected.emit(null);
        }
        this.queries.next(value);
    }

    protected onFocus(): void {
        this.open.set(true);
    }

    protected onKeydown(event: KeyboardEvent): void {
        const count = this.results().length;
        switch (event.key) {
            case 'ArrowDown':
                event.preventDefault();
                this.open.set(true);
                this.activeIndex.update((i) => Math.min(i + 1, count - 1));
                break;
            case 'ArrowUp':
                event.preventDefault();
                this.activeIndex.update((i) => Math.max(i - 1, 0));
                break;
            case 'Enter': {
                const medication = this.results()[this.activeIndex()];
                if (this.showList() && medication) {
                    event.preventDefault();
                    this.choose(medication);
                }
                break;
            }
            case 'Escape':
                this.open.set(false);
                break;
        }
    }

    protected choose(medication: Medication): void {
        this.selected = medication;
        this.text.set(medicationLabel(medication));
        this.open.set(false);
        this.medicationSelected.emit(medication);
    }

    protected clear(): void {
        this.text.set('');
        this.open.set(false);
        this.queries.next('');
        if (this.selected) {
            this.selected = null;
            this.medicationSelected.emit(null);
        }
    }

    protected optionId(index: number): string {
        return `${this.listId}-${index}`;
    }

    private searchState(query: string) {
        if (query.length < MIN_SEARCH_LENGTH) {
            return of<SearchState>({ status: 'idle', results: [] });
        }
        return this.medications.search(query).pipe(
            map((results): SearchState => ({ status: 'done', results })),
            catchError(() => of<SearchState>({ status: 'error', results: [] })),
            startWith<SearchState>({ status: 'loading', results: [] }),
        );
    }
}