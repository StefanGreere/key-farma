import { TestBed } from '@angular/core/testing';

import { AuthService } from '../auth/auth.service';
import { LiveStockChange, RealtimeService, RealtimeSocket, SOCKET_FACTORY } from './realtime.service';

type Handler = (...args: any[]) => void;

// un socket fals: retine ce trimite clientul si ne lasa sa simulam evenimentele serverului
class FakeSocket {
    connected = false;
    readonly sent: unknown[][] = [];
    connectCalls = 0;
    private readonly handlers = new Map<string, Set<Handler>>();

    constructor(readonly auth: (cb: (data: object) => void) => void) {}

    on(event: string, handler: Handler) {
        if (!this.handlers.has(event)) {
            this.handlers.set(event, new Set());
        }
        this.handlers.get(event)!.add(handler);
        return this;
    }

    off(event: string, handler: Handler) {
        this.handlers.get(event)?.delete(handler);
        return this;
    }

    emit(...args: unknown[]) {
        this.sent.push(args);
        return this;
    }

    connect() {
        this.connectCalls++;
        return this;
    }

    serverEmit(event: string, ...args: unknown[]) {
        this.handlers.get(event)?.forEach((handler) => handler(...args));
    }

    simulateConnect() {
        this.connected = true;
        this.serverEmit('connect');
    }

    authPayload(): object {
        let payload: object = {};
        this.auth((data) => (payload = data));
        return payload;
    }
}

const STOCK = {
    status: 'in_stoc' as const, freshness_class: 'confirmat' as const, confidence: 0.6,
    is_pharmacist_confirmed: false, last_report_at: '2026-12-12T10:00:00+00:00', report_count: 1,
};

describe('RealtimeService', () => {
    let socket: FakeSocket;
    let service: RealtimeService;
    let token: string | null;

    beforeEach(() => {
        token = 'jwt-de-test';
        TestBed.configureTestingModule({
            providers: [
                { provide: AuthService, useValue: { getToken: () => token } },
                {
                    provide: SOCKET_FACTORY,
                    useValue: (_url: string, auth: (cb: (data: object) => void) => void) =>
                        (socket = new FakeSocket(auth)) as unknown as RealtimeSocket,
                },
            ],
        });
        service = TestBed.inject(RealtimeService);
    });

    it('se aboneaza la medicament dupa conectare si din nou dupa reconectare', () => {
        service.watchMedication(150).subscribe();
        expect(socket.sent).toEqual([]);

        socket.simulateConnect();
        socket.serverEmit('disconnect');
        socket.simulateConnect();

        expect(socket.sent).toEqual([
            ['subscribe', { medication_id: 150 }],
            ['subscribe', { medication_id: 150 }],
        ]);
        expect(service.connected()).toBe(true);
    });

    it('transmite stock_update fara raport si ignora alte medicamente', () => {
        const received: LiveStockChange[][] = [];
        service.watchMedication(150).subscribe((changes) => received.push(changes));
        socket.simulateConnect();

        socket.serverEmit('stock_update', { pharmacy_id: 7, medication_id: 150, ...STOCK, report: { source: 'pacient' } });
        socket.serverEmit('stock_update', { pharmacy_id: 8, medication_id: 137, ...STOCK });

        expect(received).toEqual([[{ pharmacy_id: 7, medication_id: 150, ...STOCK }]]);
    });

    it('transmite toate schimbarile din freshness_changed', () => {
        const received: LiveStockChange[][] = [];
        service.watchMedication(150).subscribe((changes) => received.push(changes));

        socket.serverEmit('freshness_changed', {
            medication_id: 150,
            changes: [
                { pharmacy_id: 1, old_class: 'confirmat', ...STOCK, freshness_class: 'recent' },
                { pharmacy_id: 2, old_class: 'recent', ...STOCK, freshness_class: 'incert' },
            ],
        });

        expect(received[0].map((change) => [change.pharmacy_id, change.freshness_class, change.medication_id]))
            .toEqual([[1, 'recent', 150], [2, 'incert', 150]]);
    });

    it('la dezabonare trimite unsubscribe si nu mai primeste evenimente', () => {
        const received: unknown[] = [];
        const subscription = service.watchMedication(150).subscribe((changes) => received.push(changes));
        socket.simulateConnect();

        subscription.unsubscribe();
        socket.serverEmit('stock_update', { pharmacy_id: 7, medication_id: 150, ...STOCK });

        expect(socket.sent.at(-1)).toEqual(['unsubscribe']);
        expect(received).toEqual([]);
    });

    it('trimite tokenul, iar daca serverul il refuza se reconecteaza ca vizitator', () => {
        service.watchMedication(150).subscribe();
        expect(socket.authPayload()).toEqual({ token: 'jwt-de-test' });

        socket.serverEmit('connect_error', new Error('Token invalid sau expirat'));

        expect(socket.connectCalls).toBe(1);
        expect(socket.authPayload()).toEqual({});
    });
});
