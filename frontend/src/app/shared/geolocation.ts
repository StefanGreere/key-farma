import { GeoPoint } from '../pharmacies/pharmacy.models';

// pozitia din browser sau null daca utilizatorul refuza sau nu e disponibila
export function getCurrentPosition(timeoutMs = 8000): Promise<GeoPoint | null> {
    if (!('geolocation' in navigator)) {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
            (position) => resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
            () => resolve(null),
            { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 5 * 60 * 1000 },
        );
    });
}