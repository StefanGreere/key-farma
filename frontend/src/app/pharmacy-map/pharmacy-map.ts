import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';

import Basemap from '@arcgis/core/Basemap.js';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type GeoJSONLayer from '@arcgis/core/layers/GeoJSONLayer.js';
import PopupTemplate from '@arcgis/core/PopupTemplate.js';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer.js';
import BasemapStyle from '@arcgis/core/support/BasemapStyle.js';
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
import { createStockLayer } from '../pharmacies/stock-layer';
import { getCurrentPosition } from '../shared/geolocation';
import { IN_STOCK_FRESHNESS, InStockFreshness } from '../stock/freshness';
import { FreshnessFilter } from '../stock/freshness-filter/freshness-filter';

import { ReportTarget } from '../pharmacies/stock-popup';
import { StockReportForm } from '../stock/stock-report-form/stock-report-form';

// acelasi centru ca atributul center din pharmacy-map.html
const BUCHAREST_CENTER: GeoPoint = { lat: 44.4268, lon: 26.1025 };

@Component({
  selector: 'app-pharmacy-map',
  templateUrl: './pharmacy-map.html',
  styleUrl: './pharmacy-map.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [RouterLink, MedicationSearch, FreshnessFilter, NearestList, StockReportForm],
})
export class PharmacyMap {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly pharmacyService = inject(PharmacyService);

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
  }

  // apelata cand harta e gata, abia atunci exista obiectul map in care putem adauga straturi
  onViewReady(event: Event): void {
    const mapElement = event.target as HTMLArcgisMapElement;
    this.mapElement = mapElement;
    mapElement.map?.add(this.pharmaciesLayer);
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/']);
  }

  protected onMedicationSelected(medication: Medication | null): void {
    this.selectedMedication.set(medication);
    this.reportTarget.set(null);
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
      this.stockLayer = createStockLayer(result, (target) => this.reportTarget.set(target));
      map?.add(this.stockLayer);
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