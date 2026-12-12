import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { StockReportService } from './stock-report.service';

describe('StockReportService', () => {
    it('trimite doar farmacia, medicamentul si statusul', () => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        const service = TestBed.inject(StockReportService);
        const http = TestBed.inject(HttpTestingController);

        service.create(10, 150, 'in_stoc').subscribe();

        const request = http.expectOne(`${environment.apiUrl}/stock-reports`);
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ pharmacy_id: 10, medication_id: 150, status: 'in_stoc' });
        request.flush({ status: 'success', data: {} });
        http.verify();
    });
});