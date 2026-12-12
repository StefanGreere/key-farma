import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AuthService } from '../../auth/auth.service';
import { PharmacistPanel } from './pharmacist-panel';

const STOCK_URL = `${environment.apiUrl}/pharmacies/1/stock`;

const PHARMACY = {
    id: 1, name: 'Help Net', chain: 'Help Net', address: 'Strada Brasov 21', opening_hours: null,
    is_nonstop: false, lat: 44.42, lon: 26.03, arcgis_oid: 1,
};

const NUROFEN_ROW = {
    medication: { id: 143, name: 'Nurofen', dci: 'ibuprofen', form: 'comprimate', strength: '200 mg', rx_required: false },
    status: 'in_stoc', freshness_class: 'recent', confidence: 0.5, is_pharmacist_confirmed: false,
    last_report_at: new Date().toISOString(), report_count: 1,
};

describe('PharmacistPanel', () => {
    let fixture: ComponentFixture<PharmacistPanel>;
    let http: HttpTestingController;
    let element: HTMLElement;

    const button = (selector: string) => element.querySelector<HTMLButtonElement>(selector)!;
    const saveButton = () => button('button.save');

    async function render(): Promise<void> {
        fixture.detectChanges();
        await fixture.whenStable();
    }

    beforeEach(async () => {
        TestBed.configureTestingModule({
            imports: [PharmacistPanel],
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                provideRouter([]),
                { provide: AuthService, useValue: { user: signal({ id: 'u', email: 'f@x.ro', full_name: 'F', role: 'farmacist', pharmacy_id: 1 }), logout: () => undefined } },
            ],
        });
        http = TestBed.inject(HttpTestingController);
        fixture = TestBed.createComponent(PharmacistPanel);
        element = fixture.nativeElement;
    });

    afterEach(() => http.verify());

    function flushLoad(rows: unknown[] = [NUROFEN_ROW]): void {
        http.expectOne(`${environment.apiUrl}/pharmacies/1`).flush({ status: 'success', data: PHARMACY });
        http.expectOne(STOCK_URL).flush({ status: 'success', data: rows });
    }

    it('afiseaza farmacia si medicamentele ei, fara modificari de salvat', async () => {
        flushLoad();
        await render();

        expect(element.textContent).toContain('Help Net, Strada Brasov 21');
        expect(element.querySelector('tr[data-medication-id="143"]')?.textContent).toContain('Recent');
        expect(saveButton().disabled).toBe(true);
    });

    it('alegerea aceluiasi status ca pe server nu e o modificare', async () => {
        flushLoad();
        await render();

        button('tr[data-medication-id="143"] button[data-status="in_stoc"]').click();
        await render();

        expect(saveButton().textContent).toContain('(0)');
    });

    it('trimite doar randurile modificate si reincarca tabelul', async () => {
        flushLoad();
        await render();

        button('tr[data-medication-id="143"] button[data-status="lipsa"]').click();
        await render();
        expect(saveButton().textContent).toContain('(1)');
        expect(element.querySelector('tr[data-medication-id="143"]')?.classList).toContain('changed');

        saveButton().click();
        const request = http.expectOne((req) => req.method === 'PUT' && req.url === STOCK_URL);
        expect(request.request.body).toEqual({ items: [{ medication_id: 143, status: 'lipsa' }] });
        request.flush({ status: 'success', data: { saved: [{ id: 1 }], skipped: [] } });

        flushLoad([{ ...NUROFEN_ROW, status: 'lipsa', freshness_class: 'lipsa', is_pharmacist_confirmed: true }]);
        await render();

        expect(element.textContent).toContain('Salvate: 1');
        expect(saveButton().textContent).toContain('(0)');
    });

    it('arata mesajul serverului cand contul nu e verificat', async () => {
        http.expectOne(`${environment.apiUrl}/pharmacies/1`).flush({ status: 'success', data: PHARMACY });
        http.expectOne(STOCK_URL).flush(
            { status: 'error', error: 'Contul tau de farmacist nu a fost inca verificat de un administrator' },
            { status: 403, statusText: 'Forbidden' },
        );
        await render();

        expect(element.querySelector('[role="alert"]')?.textContent).toContain('nu a fost inca verificat');
        expect(element.querySelector('table')).toBeNull();
    });
});
