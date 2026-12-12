import { Component, computed, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

import { Medication } from '../../medications/medication.models';
import { FRESHNESS, InStockFreshness } from '../../stock/freshness';
import { GeoPoint, NearestPharmacy, formatDistance } from '../pharmacy.models';
import { PharmacyService } from '../pharmacy.service';

type ListStatus = 'locating' | 'loading' | 'done' | 'error';

interface ListState {
    status: ListStatus;
    items: NearestPharmacy[];
}

const LIST_LIMIT = 10;

@Component({
    selector: 'app-nearest-list',
    templateUrl: './nearest-list.html',
    styleUrl: './nearest-list.css',
})
export class NearestList {
    private readonly pharmacies = inject(PharmacyService);

    readonly medication = input.required<Medication>();
    readonly freshness = input.required<InStockFreshness[]>();
    readonly origin = input.required<GeoPoint | null>();
    readonly originLabel = input('centrul Bucurestiului');
    // creste dupa fiecare raport nou, ca lista sa fie ceruta din nou
    readonly refreshKey = input(0);
    readonly pharmacySelected = output<NearestPharmacy>();

    protected readonly freshnessInfo = FRESHNESS;
    protected readonly formatDistance = formatDistance;

    // cererea curenta; null cat timp nu stim de unde masuram distanta
    private readonly request = computed(() => {
        const origin = this.origin();
        this.refreshKey();
        return origin
            ? { medicationId: this.medication().id, freshness: this.freshness(), origin }
            : null;
    });

    protected readonly state = toSignal(
        toObservable(this.request).pipe(
            switchMap((request) => {
                if (!request) {
                    return of<ListState>({ status: 'locating', items: [] });
                }
                return this.pharmacies
                    .nearest(request.medicationId, request.origin, request.freshness, LIST_LIMIT)
                    .pipe(
                        map((items): ListState => ({ status: 'done', items })),
                        catchError(() => of<ListState>({ status: 'error', items: [] })),
                        startWith<ListState>({ status: 'loading', items: [] }),
                    );
            }),
        ),
        { initialValue: { status: 'locating', items: [] } as ListState },
    );
}