import GeoJSONLayer from '@arcgis/core/layers/GeoJSONLayer.js';
import CustomContent from '@arcgis/core/popup/content/CustomContent.js';
import PopupTemplate from '@arcgis/core/PopupTemplate.js';
import UniqueValueRenderer from '@arcgis/core/renderers/UniqueValueRenderer.js';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol.js';

import { FRESHNESS, FreshnessClass } from '../stock/freshness';
import { PharmacyFeatureCollection, PharmacyStock } from './pharmacy.models';
import { PopupHandlers, buildStockPopup } from './stock-popup';

const PHARMACIST_OUTLINE = '#1a237e';

// tipul de marcaj: clasa de actualitate, cu varianta "-farmacist" pentru confirmarile oficiale
type MarkerKind = FreshnessClass | 'confirmat-farmacist' | 'lipsa-farmacist';

// ordinea de desenare: rangul mic se deseneaza deasupra
const RANK: Record<MarkerKind, number> = {
    'confirmat-farmacist': 0,
    confirmat: 1,
    recent: 2,
    incert: 3,
    'lipsa-farmacist': 4,
    lipsa: 5,
    necunoscut: 6,
};

function markerSymbol(color: string, size: number, outlineColor = '#ffffff', outlineWidth = 1) {
    return new SimpleMarkerSymbol({
        style: 'circle',
        color,
        size,
        outline: { color: outlineColor, width: outlineWidth },
    });
}

function classInfo(kind: FreshnessClass, size: number) {
    const { label, description, color } = FRESHNESS[kind];
    return { value: kind, label: `${label} (${description})`, symbol: markerSymbol(color, size) };
}

function stockRenderer(): UniqueValueRenderer {
    return new UniqueValueRenderer({
        field: 'marker',
        uniqueValueInfos: [
            {
                value: 'confirmat-farmacist',
                label: 'Confirmat de farmacist',
                symbol: markerSymbol(FRESHNESS.confirmat.color, 13, PHARMACIST_OUTLINE, 3),
            },
            classInfo('confirmat', 11),
            classInfo('recent', 11),
            classInfo('incert', 11),
            {
                value: 'lipsa-farmacist',
                label: 'Lipsa, confirmata de farmacist',
                symbol: markerSymbol(FRESHNESS.lipsa.color, 13, PHARMACIST_OUTLINE, 3),
            },
            classInfo('lipsa', 11),
            classInfo('necunoscut', 6),
        ],
    });
}

// campurile de stoc asa cum le asteapta stratul: tipul de marcaj, rangul, eticheta, 0/1 in loc de boolean
// folosita la incarcarea stratului si la actualizarile live (T22)
export function stockAttributes(stock: PharmacyStock) {
    const marker: MarkerKind = stock.is_pharmacist_confirmed
        ? (`${stock.freshness_class}-farmacist` as MarkerKind)
        : stock.freshness_class;
    return {
        status: stock.status,
        freshness_class: stock.freshness_class,
        freshness_label: FRESHNESS[stock.freshness_class].label,
        marker,
        rank: RANK[marker],
        confidence: stock.confidence,
        is_pharmacist_confirmed: stock.is_pharmacist_confirmed ? 1 : 0,
        last_report_at: stock.last_report_at,
        report_count: stock.report_count,
    };
}

// pregateste proprietatile pentru ArcGIS: tipul de marcaj, rangul si eticheta
export function toLayerCollection(collection: PharmacyFeatureCollection) {
    return {
        type: 'FeatureCollection',
        features: collection.features.map((feature) => {
            const props = feature.properties;
            return {
                ...feature,
                properties: {
                    ...props,
                    ...stockAttributes(props),
                    is_nonstop: props.is_nonstop ? 1 : 0,
                },
            };
        }),
    };
}

export function createStockLayer(
    collection: PharmacyFeatureCollection,
    handlers: PopupHandlers,
): GeoJSONLayer {
    const blob = new Blob([JSON.stringify(toLayerCollection(collection))], {
        type: 'application/geo+json',
    });
    const url = URL.createObjectURL(blob);

    const layer = new GeoJSONLayer({
        url,
        title: 'Stocul medicamentului ales',
        copyright: '© OpenStreetMap contributors',
        objectIdField: 'id',
        fields: [
            { name: 'id', type: 'oid' },
            { name: 'name', type: 'string' },
            { name: 'chain', type: 'string' },
            { name: 'address', type: 'string' },
            { name: 'opening_hours', type: 'string' },
            { name: 'is_nonstop', type: 'integer' },
            { name: 'arcgis_oid', type: 'integer' },
            { name: 'status', type: 'string' },
            { name: 'freshness_class', type: 'string' },
            { name: 'freshness_label', type: 'string' },
            { name: 'marker', type: 'string' },
            { name: 'rank', type: 'integer' },
            { name: 'confidence', type: 'double' },
            { name: 'is_pharmacist_confirmed', type: 'integer' },
            { name: 'last_report_at', type: 'string' },
            { name: 'report_count', type: 'integer' },
        ],
        outFields: ['*'],
        renderer: stockRenderer(),
        orderBy: [{ field: 'rank', order: 'ascending' }],
        popupTemplate: new PopupTemplate({
            title: '{name}',
            outFields: ['*'],
            content: [
                new CustomContent({
                    outFields: ['*'],
                    creator: (event) => buildStockPopup(event?.graphic, handlers),
                }),
            ],
        }),
    });

    // dupa incarcare, datele sunt in memorie si URL-ul temporar nu mai e necesar
    layer.when().finally(() => URL.revokeObjectURL(url));
    return layer;
}