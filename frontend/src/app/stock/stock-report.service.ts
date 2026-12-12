import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { ApiResponse } from '../auth/auth.models';
import { unwrapResponse } from '../shared/api';

export type StockStatus = 'in_stoc' | 'lipsa';

// raportul salvat, asa cum il intoarce POST /api/stock-reports
export interface StockReport {
    id: number;
    pharmacy_id: number;
    medication_id: number;
    status: StockStatus;
    source: 'farmacist' | 'pacient';
    base_confidence: number;
    created_at: string;
    is_flagged: boolean;
}

@Injectable({ providedIn: 'root' })
export class StockReportService {
    private readonly http = inject(HttpClient);

    create(pharmacyId: number, medicationId: number, status: StockStatus): Observable<StockReport> {
        return this.http
            .post<ApiResponse<StockReport>>(`${environment.apiUrl}/stock-reports`, {
                pharmacy_id: pharmacyId,
                medication_id: medicationId,
                status,
            })
            .pipe(map(unwrapResponse));
    }
}