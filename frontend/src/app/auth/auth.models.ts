// tipurile folosite in comunicarea cu API-ul de autentificare
export type UserRole = 'pacient' | 'farmacist' | 'admin';

// forma comuna a raspunsurilor API: {status, data} sau {status, error}
export interface ApiResponse<T> {
    status: 'success' | 'error';
    data?: T;
    error?: string;
}

export interface AuthUser {
    id: string;
    email: string;
    full_name: string | null;
    role: UserRole;
    pharmacy_id: number | null;
}

export interface LoginResponse {
    token: string;
    user: AuthUser;
}

export interface RegisterRequest {
    email: string;
    password: string;
    full_name: string;
    role: 'pacient' | 'farmacist';
    pharmacy_arcgis_oid: number | null;
}