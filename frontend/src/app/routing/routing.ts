import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import Polyline from '@arcgis/core/geometry/Polyline.js';
import * as route from '@arcgis/core/rest/route.js';
import FeatureSet from '@arcgis/core/rest/support/FeatureSet.js';
import RouteParameters from '@arcgis/core/rest/support/RouteParameters.js';

import { GeoPoint } from '../pharmacies/pharmacy.models';

const ROUTE_SERVICE_URL =
    'https://route-api.arcgis.com/arcgis/rest/services/World/Route/NAServer/Route_World';
const EARTH_RADIUS_KM = 6371;

// farmacia spre care calculam ruta
export interface RouteDestination {
    id: number;
    name: string;
    lat: number;
    lon: number;
}

export interface RouteOption {
    destination: RouteDestination;
    minutes: number | null; // null = fara ruta reala, doar linie dreapta
    km: number;
    geometry: Polyline;
    steps: string[];
    straightLine: boolean;
}

function stop(point: GeoPoint, name: string): Graphic {
    return new Graphic({
        geometry: new Point({ latitude: point.lat, longitude: point.lon }),
        attributes: { Name: name },
    });
}

// ruta cu masina, calculata de serviciul ArcGIS
export async function solveRoute(origin: GeoPoint, destination: RouteDestination): Promise<RouteOption> {
    const params = new RouteParameters({
        stops: new FeatureSet({ features: [stop(origin, 'Plecare'), stop(destination, destination.name)] }),
        returnDirections: true,
        directionsLanguage: 'ro',
        directionsLengthUnits: 'kilometers',
    });
    const result = await route.solve(ROUTE_SERVICE_URL, params);
    const routeResult = result.routeResults[0];
    const geometry = routeResult?.route?.geometry;
    const directions = routeResult?.directions;
    if (!geometry || geometry.type !== 'polyline' || !directions) {
        throw new Error('Raspuns de rutare incomplet');
    }
    return {
        destination,
        minutes: directions.totalTime ?? 0,
        km: directions.totalLength ?? 0,
        geometry,
        steps: directions.features
            .map((feature) => feature.attributes?.text)
            .filter((text): text is string => typeof text === 'string'),
        straightLine: false,
    };
}

// distanta pe sfera, aceeasi formula ca in backend (T12)
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// varianta de rezerva: linie dreapta, fara durata
export function straightLineOption(origin: GeoPoint, destination: RouteDestination): RouteOption {
    return {
        destination,
        minutes: null,
        km: haversineKm(origin, destination),
        geometry: new Polyline({
            paths: [[[origin.lon, origin.lat], [destination.lon, destination.lat]]],
            spatialReference: { wkid: 4326 },
        }),
        steps: [],
        straightLine: true,
    };
}

export function pickFastest(options: RouteOption[]): RouteOption | null {
    return options.reduce<RouteOption | null>(
        (best, option) => (best === null || (option.minutes ?? Infinity) < (best.minutes ?? Infinity) ? option : best),
        null,
    );
}

// calculeaza rutele in paralel si o pastreaza pe cea mai rapida; nu arunca niciodata
export async function findFastestRoute(origin: GeoPoint, candidates: RouteDestination[]): Promise<RouteOption> {
    const settled = await Promise.allSettled(candidates.map((candidate) => solveRoute(origin, candidate)));
    const solved = settled
        .filter((result): result is PromiseFulfilledResult<RouteOption> => result.status === 'fulfilled')
        .map((result) => result.value);

    const fastest = pickFastest(solved);
    if (fastest) {
        return fastest;
    }
    const failure = settled.find((result) => result.status === 'rejected');
    console.warn('Rutarea ArcGIS a esuat, folosim linia dreapta', failure);
    const closest = candidates.reduce((a, b) => (haversineKm(origin, a) <= haversineKm(origin, b) ? a : b));
    return straightLineOption(origin, closest);
}

// "12 min" sau "1 h 05 min"
export function formatMinutes(minutes: number): string {
    const total = Math.round(minutes);
    if (total < 60) {
        return `${total} min`;
    }
    return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min`;
}