import { FreshnessClass } from '../stock/freshness';

export interface GeoPoint {
    lat: number;
    lon: number;
}

// farmacia, asa cum o intoarce Pharmacy.to_dict() din backend
export interface Pharmacy {
    id: number;
    name: string;
    chain: string | null;
    address: string | null;
    opening_hours: string | null;
    is_nonstop: boolean;
    lat: number;
    lon: number;
    arcgis_oid: number | null;
}

// starea stocului din v_stock_current
export interface PharmacyStock {
    status: 'in_stoc' | 'lipsa' | null;
    freshness_class: FreshnessClass;
    confidence: number | null;
    is_pharmacist_confirmed: boolean;
    last_report_at: string | null;
    report_count: number;
}

// un rezultat de la GET /api/pharmacies/nearest
export interface NearestPharmacy extends Pharmacy, PharmacyStock {
    distance_km: number;
}

// "350 m" sub 1 km, altfel "1.9 km"
export function formatDistance(km: number): string {
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

// GeoJSON-ul de la GET /api/pharmacies: lat/lon sunt in geometry, nu in properties
export interface PharmacyFeature {
    type: 'Feature';
    id: number;
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: Omit<Pharmacy, 'lat' | 'lon'> & PharmacyStock;
}

export interface PharmacyFeatureCollection {
    type: 'FeatureCollection';
    features: PharmacyFeature[];
}