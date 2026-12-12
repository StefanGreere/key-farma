import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { Medication, medicationLabel } from './medication.models';
import { MedicationService } from './medication.service';

const NUROFEN: Medication = {
    id: 143,
    name: 'Nurofen',
    dci: 'ibuprofen',
    form: 'comprimate filmate',
    strength: '200 mg',
    rx_required: false,
};

describe('MedicationService', () => {
    let service: MedicationService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        service = TestBed.inject(MedicationService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('trimite textul si limita ca parametri si intoarce lista', () => {
        let result: Medication[] | undefined;
        service.search('nurofen', 5).subscribe((list) => (result = list));

        const request = http.expectOne((req) => req.url === `${environment.apiUrl}/medications`);
        expect(request.request.method).toBe('GET');
        expect(request.request.params.get('q')).toBe('nurofen');
        expect(request.request.params.get('limit')).toBe('5');
        request.flush({ status: 'success', data: [NUROFEN] });

        expect(result).toEqual([NUROFEN]);
    });

    it('cere detaliile dupa id', () => {
        let result: Medication | undefined;
        service.getById(143).subscribe((medication) => (result = medication));

        http.expectOne(`${environment.apiUrl}/medications/143`).flush({ status: 'success', data: NUROFEN });

        expect(result).toEqual(NUROFEN);
    });
});

describe('medicationLabel', () => {
    it('afiseaza denumirea, concentratia si forma', () => {
        expect(medicationLabel(NUROFEN)).toBe('Nurofen 200 mg, comprimate filmate');
    });

    it('sare peste campurile care lipsesc', () => {
        expect(medicationLabel({ ...NUROFEN, name: 'Coldrex', strength: null, form: 'comprimate' }))
            .toBe('Coldrex, comprimate');
        expect(medicationLabel({ ...NUROFEN, strength: null, form: null })).toBe('Nurofen');
    });
});