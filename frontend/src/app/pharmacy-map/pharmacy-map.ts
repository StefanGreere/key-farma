import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import PopupTemplate from '@arcgis/core/PopupTemplate.js';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';
import Basemap from '@arcgis/core/Basemap.js';
import BasemapStyle from '@arcgis/core/support/BasemapStyle.js';

// inregistreaza componentele web ArcGIS folosite in sablon
import '@arcgis/map-components/components/arcgis-map';
import '@arcgis/map-components/components/arcgis-zoom';
import '@arcgis/map-components/components/arcgis-locate';

import { environment } from '../../environments/environment';

import { AuthService } from '../auth/auth.service';

import { MedicationSearch } from '../medications/medication-search/medication-search';
import { Medication } from '../medications/medication.models';

import { medicationLabel } from '../medications/medication.models';
import { FreshnessFilter } from '../stock/freshness-filter/freshness-filter';
import { IN_STOCK_FRESHNESS, InStockFreshness } from '../stock/freshness';

import { NearestList } from '../pharmacies/nearest-list/nearest-list';
import { GeoPoint, NearestPharmacy } from '../pharmacies/pharmacy.models';
import { getCurrentPosition } from '../shared/geolocation';

// acelasi centru ca atributul center din pharmacy-map.html
const BUCHAREST_CENTER: GeoPoint = { lat: 44.4268, lon: 26.1025 };

@Component({
  selector: 'app-pharmacy-map',
  templateUrl: './pharmacy-map.html',
  styleUrl: './pharmacy-map.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [RouterLink, MedicationSearch, FreshnessFilter, NearestList],
})
export class PharmacyMap {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  // medicamentul ales in bara de cautare, il folosim la T14 pentru stocul de pe harta
  protected readonly selectedMedication = signal<Medication | null>(null);

  // clasele de actualitate afisate, T14 le trimite la server ca filtru
  protected readonly freshnessFilter = signal<InStockFreshness[]>([...IN_STOCK_FRESHNESS]);
  // punctul de la care masuram distantele: locatia utilizatorului sau centrul orasului
  protected readonly origin = signal<GeoPoint | null>(null);
  protected readonly originLabel = signal('centrul Bucurestiului');
  private mapElement: HTMLArcgisMapElement | null = null;
  protected readonly medicationLabel = medicationLabel;

  protected onMedicationSelected(medication: Medication | null): void {
    this.selectedMedication.set(medication);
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

  // punctul farmaciei din Feature Layer, gasit dupa ObjectId (arcgis_oid)
  private async findPharmacyFeature(pharmacy: NearestPharmacy) {
    if (pharmacy.arcgis_oid === null) {
      return null;
    }
    const { features } = await this.pharmaciesLayer.queryFeatures({
      objectIds: [pharmacy.arcgis_oid],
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

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/']);
  }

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

  // apelata cand harta e gata, abia atunci exista obiectul map in care putem adauga straturi
  onViewReady(event: Event): void {
    const mapElement = event.target as HTMLArcgisMapElement;
    this.mapElement = mapElement;
    mapElement.map?.add(this.pharmaciesLayer);
  }
}