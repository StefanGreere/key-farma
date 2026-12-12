import { formatTimeAgo } from './time-ago';

describe('formatTimeAgo', () => {
    const now = new Date('2026-12-12T12:00:00Z');

    it('formateaza minute, ore si zile', () => {
        expect(formatTimeAgo('2026-12-12T11:59:50Z', now)).toBe('chiar acum');
        expect(formatTimeAgo('2026-12-12T11:35:00Z', now)).toBe('acum 25 min');
        expect(formatTimeAgo('2026-12-12T11:00:00Z', now)).toBe('acum o ora');
        expect(formatTimeAgo('2026-12-12T07:00:00Z', now)).toBe('acum 5 ore');
        expect(formatTimeAgo('2026-12-11T10:00:00Z', now)).toBe('acum o zi');
        expect(formatTimeAgo('2026-12-09T12:00:00Z', now)).toBe('acum 3 zile');
    });

    it('trateaza o ora din viitor ca "chiar acum"', () => {
        expect(formatTimeAgo('2026-12-12T12:01:00Z', now)).toBe('chiar acum');
    });
});