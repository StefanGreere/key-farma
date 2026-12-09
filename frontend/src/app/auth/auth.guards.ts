import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { UserRole } from './auth.models';
import { AuthService } from './auth.service';

// permite accesul doar utilizatorilor logati care au unul din rolurile date
export function roleGuard(...allowedRoles: UserRole[]): CanActivateFn {
    return (_route, state) => {
        const auth = inject(AuthService);
        const router = inject(Router);
        const role = auth.role();

        if (!role || !auth.getToken()) {
            return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
        }
        if (!allowedRoles.includes(role)) {
            return router.createUrlTree(['/']);
        }
        return true;
    };
}

// paginile de login/inregistrare sunt doar pentru utilizatorii nelogati
export const guestGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.isLoggedIn() ? router.createUrlTree(['/']) : true;
};