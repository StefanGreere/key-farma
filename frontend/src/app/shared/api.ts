import { ApiResponse } from '../auth/auth.models';

// scoate data din raspunsul {status, data}, altfel arunca eroarea serverului
export function unwrapResponse<T>(response: ApiResponse<T>): T {
    if (response.status !== 'success' || response.data === undefined) {
        throw new Error(response.error ?? 'Raspuns invalid de la server');
    }
    return response.data;
}