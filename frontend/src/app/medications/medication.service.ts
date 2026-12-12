import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { ApiResponse } from '../auth/auth.models';
import { unwrapResponse } from '../shared/api';
import { Medication } from './medication.models';

// aceeasi limita ca in backend (MIN_QUERY_LENGTH din routes/medications.py)
export const MIN_SEARCH_LENGTH = 2;

@Injectable({ providedIn: 'root' })
export class MedicationService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiUrl}/medications`;

    search(query: string, limit = 10): Observable<Medication[]> {
        const params = new HttpParams().set('q', query).set('limit', limit);
        return this.http
            .get<ApiResponse<Medication[]>>(this.baseUrl, { params })
            .pipe(map(unwrapResponse));
    }

    getById(id: number): Observable<Medication> {
        return this.http
            .get<ApiResponse<Medication>>(`${this.baseUrl}/${id}`)
            .pipe(map(unwrapResponse));
    }
}