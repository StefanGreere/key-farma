import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { ApiResponse } from '../auth/auth.models';
import { unwrapResponse } from '../shared/api';
import { GeoPoint, NearestPharmacy, PharmacyFeatureCollection } from './pharmacy.models';
import { FreshnessClass } from '../stock/freshness';

@Injectable({ providedIn: 'root' })
export class PharmacyService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiUrl}/pharmacies`;

    nearest(
        medicationId: number,
        origin: GeoPoint,
        freshness: readonly string[],
        limit = 10,
    ): Observable<NearestPharmacy[]> {
        const params = new HttpParams()
            .set('medication_id', medicationId)
            .set('lat', origin.lat)
            .set('lon', origin.lon)
            .set('limit', limit)
            .set('freshness', freshness.join(','));
        return this.http
            .get<ApiResponse<NearestPharmacy[]>>(`${this.baseUrl}/nearest`, { params })
            .pipe(map(unwrapResponse));
    }

    stockGeoJson(
        medicationId: number,
        freshness: readonly FreshnessClass[],
    ): Observable<PharmacyFeatureCollection> {
        const params = new HttpParams()
            .set('medication_id', medicationId)
            .set('freshness', freshness.join(','));
        return this.http
            .get<ApiResponse<PharmacyFeatureCollection>>(this.baseUrl, { params })
            .pipe(map(unwrapResponse));
    }
}