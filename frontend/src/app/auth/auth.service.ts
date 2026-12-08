import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';

import { environment } from '../../environments/environment';
import { ApiResponse, AuthUser, LoginResponse, RegisterRequest } from './auth.models';

const TOKEN_KEY = 'keyfarma_token';
const USER_KEY = 'keyfarma_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly http = inject(HttpClient);
    private readonly currentUser = signal<AuthUser | null>(this.loadUser());

    // starea publica, doar pentru citire
    readonly user = this.currentUser.asReadonly();
    readonly isLoggedIn = computed(() => this.currentUser() !== null);
    readonly role = computed(() => this.currentUser()?.role ?? null);

    login(email: string, password: string): Observable<AuthUser> {
        return this.http
            .post<ApiResponse<LoginResponse>>(`${environment.apiUrl}/auth/login`, { email, password })
            .pipe(
                map((response) => this.unwrap(response)),
                tap(({ token, user }) => this.saveSession(token, user)),
                map(({ user }) => user),
            );
    }

    register(request: RegisterRequest): Observable<void> {
        return this.http
            .post<ApiResponse<unknown>>(`${environment.apiUrl}/auth/register`, request)
            .pipe(map((response) => void this.unwrap(response)));
    }

    logout(): void {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        this.currentUser.set(null);
    }

    // tokenul valid curent sau null
    getToken(): string | null {
        const token = localStorage.getItem(TOKEN_KEY);
        if (!token) {
            return null;
        }
        if (this.isExpired(token)) {
            this.logout();
            return null;
        }
        return token;
    }

    private unwrap<T>(response: ApiResponse<T>): T {
        if (response.status !== 'success' || response.data === undefined) {
            throw new Error(response.error ?? 'Raspuns invalid de la server');
        }
        return response.data;
    }

    private saveSession(token: string, user: AuthUser): void {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        this.currentUser.set(user);
    }

    private loadUser(): AuthUser | null {
        const token = localStorage.getItem(TOKEN_KEY);
        const savedUser = localStorage.getItem(USER_KEY);
        if (!token || !savedUser || this.isExpired(token)) {
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
            return null;
        }
        try {
            return JSON.parse(savedUser) as AuthUser;
        } catch {
            return null;
        }
    }

    // citeste campul exp din payload-ul JWT si il compara cu ora curenta
    private isExpired(token: string): boolean {
        try {
            const payloadBase64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const payload = JSON.parse(atob(payloadBase64));
            return typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now();
        } catch {
            return true;
        }
    }
}