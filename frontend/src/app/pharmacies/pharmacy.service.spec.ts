import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { formatDistance } from './pharmacy.models';
import { PharmacyService } from './pharmacy.service';

import { toLayerCollection } from './stock-layer';

describe('PharmacyService', () => {
    let service: PharmacyService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        service = TestBed.inject(PharmacyService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('trimite medicamentul, originea, limita si filtrele', () => {
        service.nearest(150, { lat: 44.42, lon: 26.13 }, ['confirmat', 'recent'], 5).subscribe();

        const request = http.expectOne((req) => req.url === `${environment.apiUrl}/pharmacies/nearest`);
        expect(request.request.params.get('medication_id')).toBe('150');
        expect(request.request.params.get('lat')).toBe('44.42');
        expect(request.request.params.get('lon')).toBe('26.13');
        expect(request.request.params.get('limit')).toBe('5');
        expect(request.request.params.get('freshness')).toBe('confirmat,recent');
        request.flush({ status: 'success', data: [] });
    });
});

describe('formatDistance', () => {
    it('afiseaza metri sub 1 km si kilometri cu o zecimala peste', () => {
        expect(formatDistance(0.153)).toBe('153 m');
        expect(formatDistance(1.874)).toBe('1.9 km');
    });
});

describe('toLayerCollection', () => {
    it('combina clasa cu confirmarea farmacistului si stabileste rangul', () => {
        const base = {
            id: 1, name: 'F', chain: null, address: null, opening_hours: null, is_nonstop: false,
            arcgis_oid: 1, status: 'in_stoc' as const, confidence: 1, last_report_at: null, report_count: 1,
        };
        const result = toLayerCollection({
            type: 'FeatureCollection',
            features: [
                {
                    type: 'Feature', id: 1, geometry: { type: 'Point', coordinates: [26.1, 44.4] },
                    properties: { ...base, freshness_class: 'confirmat', is_pharmacist_confirmed: true }
                },
                {
                    type: 'Feature', id: 2, geometry: { type: 'Point', coordinates: [26.1, 44.4] },
                    properties: { ...base, id: 2, freshness_class: 'necunoscut', is_pharmacist_confirmed: false }
                },
            ],
        });

        const [first, second] = result.features.map((feature) => feature.properties);
        expect(first.marker).toBe('confirmat-farmacist');
        expect(first.rank).toBe(0);
        expect(first.is_pharmacist_confirmed).toBe(1);
        expect(second.marker).toBe('necunoscut');
        expect(second.rank).toBe(6);
        expect(second.is_nonstop).toBe(0);
    });
});