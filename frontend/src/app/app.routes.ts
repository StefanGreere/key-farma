import { Routes } from '@angular/router';

import { guestGuard, roleGuard } from './auth/auth.guards';
import { LoginPage } from './auth/login-page/login-page';
import { RegisterPage } from './auth/register-page/register-page';
import { PharmacistPanel } from './pharmacist/pharmacist-panel/pharmacist-panel';
import { PharmacyMap } from './pharmacy-map/pharmacy-map';

export const routes: Routes = [
  { path: '', component: PharmacyMap },
  { path: 'login', component: LoginPage, canActivate: [guestGuard] },
  { path: 'register', component: RegisterPage, canActivate: [guestGuard] },
  { path: 'farmacist', component: PharmacistPanel, canActivate: [roleGuard('farmacist')] },
  { path: '**', redirectTo: '' },
];