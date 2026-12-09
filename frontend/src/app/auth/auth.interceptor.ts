import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
    const auth = inject(AuthService);
    const router = inject(Router);

    // tokenul se trimite doar catre API-ul nostru, niciodata catre alte servicii
    const isApiRequest = request.url.startsWith(environment.apiUrl);
    const token = isApiRequest ? auth.getToken() : null;

    const authorizedRequest = token
        ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
        : request;

    return next(authorizedRequest).pipe(
        catchError((error: HttpErrorResponse) => {
            // 401 la o cerere trimisa cu token, sesiunea nu mai e valida pe server
            if (isApiRequest && token && error.status === 401) {
                auth.logout();
                router.navigate(['/login']);
            }
            return throwError(() => error);
        }),
    );
};