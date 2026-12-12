import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { PharmacyStockService, StockUpdateResult } from './pharmacy-stock.service';

describe('PharmacyStockService', () => {
    let service: PharmacyStockService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        service = TestBed.inject(PharmacyStockService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('cere stocul farmaciei', () => {
        let rows: unknown;
        service.stock(1).subscribe((result) => (rows = result));

        http.expectOne(`${environment.apiUrl}/pharmacies/1/stock`).flush({ status: 'success', data: [] });

        expect(rows).toEqual([]);
    });

    it('trimite randurile modificate cu PUT, in campul items', () => {
        const items = [{ medication_id: 143, status: 'lipsa' as const }];
        let result: StockUpdateResult | undefined;
        service.save(1, items).subscribe((value) => (result = value));

        const request = http.expectOne(`${environment.apiUrl}/pharmacies/1/stock`);
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual({ items });
        request.flush({
            status: 'success',
            data: { saved: [], skipped: [{ medication_id: 143, error: 'peste 15 min' }] },
        });

        expect(result?.skipped[0].medication_id).toBe(143);
    });
});
