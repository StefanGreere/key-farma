import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { ApiResponse } from '../auth/auth.models';
import { Medication } from '../medications/medication.models';
import { Pharmacy, PharmacyStock } from '../pharmacies/pharmacy.models';
import { unwrapResponse } from '../shared/api';
import { StockReport, StockStatus } from '../stock/stock-report.service';

// un rand de la GET /api/pharmacies/<id>/stock
export interface PharmacyStockRow extends PharmacyStock {
    medication: Medication;
}

export interface StockUpdateItem {
    medication_id: number;
    status: StockStatus;
}

// rezultatul de la PUT: ce s-a salvat si ce a fost sarit (de exemplu, limita de 15 minute)
export interface StockUpdateResult {
    saved: StockReport[];
    skipped: { medication_id: number; error: string }[];
}

@Injectable({ providedIn: 'root' })
export class PharmacyStockService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiUrl}/pharmacies`;

    pharmacy(pharmacyId: number): Observable<Pharmacy> {
        return this.http
            .get<ApiResponse<Pharmacy>>(`${this.baseUrl}/${pharmacyId}`)
            .pipe(map(unwrapResponse));
    }

    stock(pharmacyId: number): Observable<PharmacyStockRow[]> {
        return this.http
            .get<ApiResponse<PharmacyStockRow[]>>(`${this.baseUrl}/${pharmacyId}/stock`)
            .pipe(map(unwrapResponse));
    }

    save(pharmacyId: number, items: StockUpdateItem[]): Observable<StockUpdateResult> {
        return this.http
            .put<ApiResponse<StockUpdateResult>>(`${this.baseUrl}/${pharmacyId}/stock`, { items })
            .pipe(map(unwrapResponse));
    }
}
