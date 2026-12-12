import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { Socket, io } from 'socket.io-client';

import { environment } from '../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { PharmacyStock } from '../pharmacies/pharmacy.models';

// noua stare a unei farmacii pentru medicamentul urmarit
export interface LiveStockChange extends PharmacyStock {
    pharmacy_id: number;
    medication_id: number;
}

// partea din socket.io folosita aici; in teste se inlocuieste cu un socket fals
export type RealtimeSocket = Pick<Socket, 'on' | 'off' | 'emit' | 'connect' | 'connected'>;
type AuthCallback = (data: object) => void;

export const SOCKET_FACTORY = new InjectionToken<(url: string, auth: (cb: AuthCallback) => void) => RealtimeSocket>(
    'SOCKET_FACTORY',
    { providedIn: 'root', factory: () => (url, auth) => io(url, { auth }) },
);

const TOKEN_REJECTED = 'Token invalid sau expirat';

// Socket.IO ruleaza pe acelasi server ca API-ul, dar fara prefixul /api
const SOCKET_URL = new URL(environment.apiUrl).origin;

@Injectable({ providedIn: 'root' })
export class RealtimeService {
    private readonly auth = inject(AuthService);
    private readonly createSocket = inject(SOCKET_FACTORY);
    private socket: RealtimeSocket | null = null;
    // serverul a refuzat tokenul: ne reconectam ca vizitator, actualizarile sunt aceleasi
    private anonymous = false;

    readonly connected = signal(false);

    // evenimentele stock_update (T17) si freshness_changed (T19) pentru un medicament
    watchMedication(medicationId: number): Observable<LiveStockChange[]> {
        return new Observable<LiveStockChange[]>((subscriber) => {
            const socket = this.ensureSocket();

            // camerele se pierd la reconectare, deci ne abonam la fiecare "connect"
            const subscribe = () => socket.emit('subscribe', { medication_id: medicationId });
            const onStockUpdate = (payload: LiveStockChange & { report?: unknown }) => {
                if (payload.medication_id === medicationId) {
                    const { report, ...change } = payload;
                    subscriber.next([change]);
                }
            };
            const onFreshnessChanged = (payload: { medication_id: number; changes: Omit<LiveStockChange, 'medication_id'>[] }) => {
                if (payload.medication_id === medicationId) {
                    subscriber.next(payload.changes.map((change) => ({ ...change, medication_id: medicationId })));
                }
            };

            socket.on('connect', subscribe);
            socket.on('stock_update', onStockUpdate);
            socket.on('freshness_changed', onFreshnessChanged);
            if (socket.connected) {
                subscribe();
            }

            return () => {
                socket.off('connect', subscribe);
                socket.off('stock_update', onStockUpdate);
                socket.off('freshness_changed', onFreshnessChanged);
                socket.emit('unsubscribe');
            };
        });
    }

    private ensureSocket(): RealtimeSocket {
        if (this.socket) {
            return this.socket;
        }
        // tokenul se citeste la fiecare conectare, deci se aplica si dupa login/logout
        const socket = this.createSocket(SOCKET_URL, (cb) => cb(this.authPayload()));
        socket.on('connect', () => this.connected.set(true));
        socket.on('disconnect', () => this.connected.set(false));
        socket.on('connect_error', (error: Error) => {
            this.connected.set(false);
            // un refuz al serverului nu e reincercat automat de socket.io: ne reconectam noi, fara token
            if (error.message === TOKEN_REJECTED && !this.anonymous) {
                this.anonymous = true;
                socket.connect();
            }
        });
        this.socket = socket;
        return socket;
    }

    private authPayload(): object {
        const token = this.anonymous ? null : this.auth.getToken();
        return token ? { token } : {};
    }
}
