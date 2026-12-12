import { RouteOption, formatMinutes, haversineKm, pickFastest } from './routing';

describe('routing', () => {
    it('alege ruta cu durata minima', () => {
        const option = (id: number, minutes: number | null) =>
            ({ destination: { id, name: `F${id}`, lat: 0, lon: 0 }, minutes } as RouteOption);

        expect(pickFastest([option(1, 14), option(2, 9), option(3, 11)])?.destination.id).toBe(2);
        expect(pickFastest([option(1, null), option(2, 20)])?.destination.id).toBe(2);
        expect(pickFastest([])).toBeNull();
    });

    it('calculeaza distanta haversine', () => {
        const bucuresti = { lat: 44.4268, lon: 26.1025 };
        expect(haversineKm(bucuresti, bucuresti)).toBe(0);
        // un grad de latitudine are aproximativ 111,2 km
        expect(haversineKm({ lat: 44, lon: 26 }, { lat: 45, lon: 26 })).toBeCloseTo(111.2, 1);
    });

    it('formateaza durata', () => {
        expect(formatMinutes(12.4)).toBe('12 min');
        expect(formatMinutes(65)).toBe('1 h 05 min');
    });
});