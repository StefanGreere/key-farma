import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, firstValueFrom, of, switchMap } from 'rxjs';

import Basemap from '@arcgis/core/Basemap.js';
import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type GeoJSONLayer from '@arcgis/core/layers/GeoJSONLayer.js';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer.js';
import PopupTemplate from '@arcgis/core/PopupTemplate.js';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer.js';
import BasemapStyle from '@arcgis/core/support/BasemapStyle.js';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';

// inregistreaza componentele web ArcGIS folosite in sablon
import '@arcgis/map-components/components/arcgis-map';
import '@arcgis/map-components/components/arcgis-zoom';
import '@arcgis/map-components/components/arcgis-locate';
import '@arcgis/map-components/components/arcgis-legend';

import { environment } from '../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { MedicationSearch } from '../medications/medication-search/medication-search';
import { Medication, medicationLabel } from '../medications/medication.models';
import { NearestList } from '../pharmacies/nearest-list/nearest-list';
import { GeoPoint, NearestPharmacy, PharmacyFeatureCollection } from '../pharmacies/pharmacy.models';
import { PharmacyService } from '../pharmacies/pharmacy.service';
import { createStockLayer, stockAttributes } from '../pharmacies/stock-layer';
import { ReportTarget } from '../pharmacies/stock-popup';
import { LiveStockChange, RealtimeService } from '../realtime/realtime.service';
import { RoutePanel, RouteState } from '../routing/route-panel/route-panel';
import { RouteDestination, RouteOption, findFastestRoute } from '../routing/routing';
import { getCurrentPosition } from '../shared/geolocation';
import { IN_STOCK_FRESHNESS, InStockFreshness } from '../stock/freshness';
import { FreshnessFilter } from '../stock/freshness-filter/freshness-filter';
import { StockReportForm } from '../stock/stock-report-form/stock-report-form';

// acelasi centru ca atributul center din pharmacy-map.html
const BUCHAREST_CENTER: GeoPoint = { lat: 44.4268, lon: 26.1025 };
// cate farmacii apropiate comparam la "ruta cea mai rapida" (Fluxul 1)
const ROUTE_CANDIDATES = 3;

@Component({
  selector: 'app-pharmacy-map',
  templateUrl: './pharmacy-map.html',
  styleUrl: './pharmacy-map.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [RouterLink, MedicationSearch, FreshnessFilter, NearestList, StockReportForm, RoutePanel],
})
export class PharmacyMap {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly pharmacyService = inject(PharmacyService);
  private readonly realtime = inject(RealtimeService);

  // true cat timp conexiunea Socket.IO e activa (indicatorul "Live" din panou)
  protected readonly live = this.realtime.connected;
  // creste la fiecare actualizare live, ca lista celor mai apropiate farmacii sa fie ceruta din nou
  protected readonly liveTick = signal(0);
  protected readonly listRefreshKey = computed(() => this.refreshTick() + this.liveTick());

  // medicamentul ales in bara de cautare
  protected readonly selectedMedication = signal<Medication | null>(null);
  // clasele de actualitate cu stoc alese in filtre
  protected readonly freshnessFilter = signal<InStockFreshness[]>([...IN_STOCK_FRESHNESS]);
  protected readonly medicationLabel = medicationLabel;

  // punctul de la care masuram distantele: locatia utilizatorului sau centrul orasului
  protected readonly origin = signal<GeoPoint | null>(null);
  protected readonly originLabel = signal('centrul Bucurestiului');

  protected readonly stockError = signal(false);
  // farmacia pentru care e deschis formularul de raportare
  protected readonly reportTarget = signal<ReportTarget | null>(null);
  // creste dupa fiecare raport, ca harta si lista sa fie cerute din nou
  protected readonly refreshTick = signal(0);

  // starea panoului de ruta
  protected readonly routeState = signal<RouteState>({ status: 'idle' });
  // fiecare cerere de ruta primeste un numar; rezultatele vechi sunt ignorate
  private routeRequestId = 0;

  private mapElement: HTMLArcgisMapElement | null = null;
  private stockLayer: GeoJSONLayer | null = null;

  // ce stoc afisam: medicamentul ales si clasele cerute (filtrele + lipsa + fara date)
  private readonly stockRequest = computed(() => {
    const medication = this.selectedMedication();
    this.refreshTick();
    return medication
      ? { medicationId: medication.id, freshness: [...this.freshnessFilter(), 'lipsa', 'necunoscut'] as const }
      : null;
  });

  protected readonly basemap = new Basemap({
    style: new BasemapStyle({ id: 'arcgis/streets', language: 'ro' }),
  });

  // stratul cu farmaciile, publicat in ArcGIS Online la T6
  private readonly pharmaciesLayer = new FeatureLayer({
    url: environment.pharmaciesLayerUrl,
    title: 'Farmacii Bucuresti',
    copyright: '© OpenStreetMap contributors',
    outFields: ['name', 'chain', 'address', 'opening_hours', 'is_nonstop'],
    renderer: new SimpleRenderer({
      symbol: new SimpleMarkerSymbol({
        style: 'circle',
        color: [0, 121, 107, 0.9],
        size: 8,
        outline: { color: [255, 255, 255], width: 1 },
      }),
    }),
    popupTemplate: new PopupTemplate({
      title: '{name}',
      content: '{address}<br>Program: {opening_hours}',
    }),
  });

  // ruta desenata si punctul de plecare; listMode 'hide' = nu apare in legenda
  private readonly routeLayer = new GraphicsLayer({ title: 'Ruta', listMode: 'hide' });

  constructor() {
    toObservable(this.stockRequest)
      .pipe(
        switchMap((request) => {
          if (!request) {
            return of(null);
          }
          return this.pharmacyService
            .stockGeoJson(request.medicationId, request.freshness)
            .pipe(catchError(() => of('error' as const)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((result) => this.showStock(result));

    // T22: actualizarile live pentru medicamentul ales; la alt medicament, abonarea veche se inchide
    toObservable(this.selectedMedication)
      .pipe(
        switchMap((medication) => (medication ? this.realtime.watchMedication(medication.id) : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe((changes) => void this.applyLiveChanges(changes));
  }

  // apelata cand harta e gata, abia atunci exista obiectul map in care putem adauga straturi
  onViewReady(event: Event): void {
    const mapElement = event.target as HTMLArcgisMapElement;
    this.mapElement = mapElement;
    mapElement.map?.addMany([this.pharmaciesLayer, this.routeLayer]);
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/']);
  }

  protected onMedicationSelected(medication: Medication | null): void {
    this.selectedMedication.set(medication);
    this.reportTarget.set(null);
    this.clearRoute();
    if (medication && !this.origin()) {
      void this.locateUser();
    }
  }

  protected async onPharmacySelected(pharmacy: NearestPharmacy): Promise<void> {
    const mapElement = this.mapElement;
    if (!mapElement) {
      return;
    }
    try {
      const feature = await this.findPharmacyFeature(pharmacy);
      if (feature) {
        await mapElement.goTo({ target: feature, zoom: 17 });
        const geometry = feature.geometry;
        const location = geometry?.type === 'point' ? geometry : undefined;
        void mapElement.openPopup({ features: [feature], location });
      } else {
        await mapElement.goTo({ center: [pharmacy.lon, pharmacy.lat], zoom: 17 });
      }
    } catch {
      // animatia a fost intrerupta (de exemplu, alt click rapid); nu e o eroare
    }
  }

  // raport salvat: inchidem popup-ul vechi si cerem din nou harta si lista
  protected onStockReported(): void {
    void this.mapElement?.closePopup();
    this.refreshTick.update((tick) => tick + 1);
  }

  // butonul din panou: ruta cea mai rapida spre una dintre cele mai apropiate farmacii cu stoc
  protected async showFastestRoute(): Promise<void> {
    const medication = this.selectedMedication();
    if (!medication) {
      return;
    }
    const requestId = this.startRoute();
    try {
      const origin = await this.ensureOrigin();
      const nearest = await firstValueFrom(
        this.pharmacyService.nearest(medication.id, origin, this.freshnessFilter(), ROUTE_CANDIDATES),
      );
      if (requestId !== this.routeRequestId) {
        return;
      }
      if (nearest.length === 0) {
        this.routeState.set({ status: 'error', message: 'Nicio farmacie cu stoc pentru filtrele alese.' });
        return;
      }
      const candidates: RouteDestination[] = nearest.map((p) => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon }));
      const option = await findFastestRoute(origin, candidates);
      this.finishRoute(requestId, origin, option, candidates.length);
    } catch {
      if (requestId === this.routeRequestId) {
        this.routeState.set({ status: 'error', message: 'Farmaciile apropiate nu au putut fi incarcate.' });
      }
    }
  }

  // butonul Traseu din popup: ruta spre o farmacie anume
  private async routeTo(destination: RouteDestination): Promise<void> {
    void this.mapElement?.closePopup();
    const requestId = this.startRoute();
    const origin = await this.ensureOrigin();
    const option = await findFastestRoute(origin, [destination]);
    this.finishRoute(requestId, origin, option, 1);
  }

  protected clearRoute(): void {
    this.routeRequestId++;
    this.routeLayer.removeAll();
    this.routeState.set({ status: 'idle' });
  }

  private startRoute(): number {
    this.routeLayer.removeAll();
    this.routeState.set({ status: 'loading' });
    return ++this.routeRequestId;
  }

  private finishRoute(requestId: number, origin: GeoPoint, option: RouteOption, candidates: number): void {
    if (requestId !== this.routeRequestId) {
      return; // intre timp s-a cerut alta ruta sau a fost stearsa
    }
    this.drawRoute(origin, option);
    this.routeState.set({ status: 'done', option, candidates });
  }

  private drawRoute(origin: GeoPoint, option: RouteOption): void {
    this.routeLayer.removeAll();
    this.routeLayer.addMany([
      new Graphic({
        geometry: option.geometry,
        symbol: new SimpleLineSymbol({
          color: [21, 101, 192, 0.9],
          width: option.straightLine ? 3 : 5,
          style: option.straightLine ? 'dash' : 'solid',
        }),
      }),
      new Graphic({
        geometry: new Point({ latitude: origin.lat, longitude: origin.lon }),
        symbol: new SimpleMarkerSymbol({
          style: 'circle',
          color: [21, 101, 192],
          size: 12,
          outline: { color: [255, 255, 255], width: 2 },
        }),
      }),
    ]);
    // incadram harta pe ruta; o animatie intrerupta nu e o eroare
    this.mapElement?.goTo(this.routeLayer.graphics.toArray()).catch(() => undefined);
  }

  private async ensureOrigin(): Promise<GeoPoint> {
    if (!this.origin()) {
      await this.locateUser();
    }
    return this.origin() ?? BUCHAREST_CENTER;
  }

  // T22: actualizeaza bulinele schimbate direct in strat, fara sa reincarce harta
  private async applyLiveChanges(changes: LiveStockChange[]): Promise<void> {
    if (changes.length === 0) {
      return;
    }
    // lista se reimprospateaza imediat, chiar daca harta nu poate fi actualizata
    this.liveTick.update((tick) => tick + 1);

    const layer = this.stockLayer;
    const request = this.stockRequest();
    if (!layer || !request) {
      return;
    }
    // clasele afisate acum (filtrele + lipsa + fara date)
    const shown = new Set<string>(request.freshness);

    try {
      const { features } = await layer.queryFeatures({
        objectIds: changes.map((change) => change.pharmacy_id),
        outFields: ['*'],
        returnGeometry: true,
      });
      if (layer !== this.stockLayer) {
        return; // intre timp s-a ales alt medicament sau alt filtru
      }
      const existing = new Map(features.map((feature) => [feature.attributes['id'] as number, feature]));

      const updateFeatures = [];
      const deleteFeatures = [];
      let missing = false;
      for (const change of changes) {
        const feature = existing.get(change.pharmacy_id);
        const visible = shown.has(change.freshness_class);
        if (feature && visible) {
          feature.attributes = { ...feature.attributes, ...stockAttributes(change) };
          updateFeatures.push(feature);
        } else if (feature) {
          deleteFeatures.push(feature); // a trecut intr-o clasa ascunsa de filtre
        } else if (visible) {
          missing = true; // farmacia nu era in strat (era filtrata): nu avem coordonatele ei aici
        }
      }

      if (updateFeatures.length || deleteFeatures.length) {
        await layer.applyEdits({ updateFeatures, deleteFeatures });
      }
      if (missing) {
        this.refreshTick.update((tick) => tick + 1); // caz rar: cerem din nou tot stratul
      }
    } catch (error) {
      console.warn('Actualizarea live a hartii a esuat', error);
    }
  }

  // inlocuieste stratul cu stocul; null = revenim la stratul cu toate farmaciile
  private showStock(result: PharmacyFeatureCollection | 'error' | null): void {
    const map = this.mapElement?.map;
    if (this.stockLayer) {
      map?.remove(this.stockLayer);
      this.stockLayer.destroy();
      this.stockLayer = null;
    }
    this.stockError.set(result === 'error');

    if (result && result !== 'error') {
      this.stockLayer = createStockLayer(result, {
        onReport: (target) => this.reportTarget.set(target),
        onRoute: (destination) => void this.routeTo(destination),
      });
      map?.add(this.stockLayer);
      // ruta ramane desenata deasupra farmaciilor
      if (map) {
        map.reorder(this.routeLayer, map.layers.length - 1);
      }
    }
    this.pharmaciesLayer.visible = this.stockLayer === null;
  }

  // punctul farmaciei: din stratul cu stocul (dupa id) sau din Feature Layer (dupa arcgis_oid)
  private async findPharmacyFeature(pharmacy: NearestPharmacy) {
    const objectId = this.stockLayer ? pharmacy.id : pharmacy.arcgis_oid;
    if (objectId === null) {
      return null;
    }
    const layer = this.stockLayer ?? this.pharmaciesLayer;
    const { features } = await layer.queryFeatures({
      objectIds: [objectId],
      outFields: ['*'],
      returnGeometry: true,
    });
    return features[0] ?? null;
  }

  private async locateUser(): Promise<void> {
    const position = await getCurrentPosition();
    this.origin.set(position ?? BUCHAREST_CENTER);
    this.originLabel.set(position ? 'locatia ta' : 'centrul Bucurestiului');
  }
}
