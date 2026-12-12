import type Graphic from '@arcgis/core/Graphic.js';

import { RouteDestination } from '../routing/routing';
import { FRESHNESS, FreshnessClass } from '../stock/freshness';
import { formatTimeAgo } from '../stock/time-ago';

// farmacia pentru care se deschide formularul de raportare
export interface ReportTarget {
    id: number;
    name: string;
}

// ce face harta cand utilizatorul apasa butoanele din popup
export interface PopupHandlers {
    onReport(target: ReportTarget): void;
    onRoute(destination: RouteDestination): void;
}

type Attributes = Record<string, any>;

function line(label: string, value: string): HTMLElement {
    const paragraph = document.createElement('p');
    paragraph.style.margin = '0 0 4px';
    const strong = document.createElement('strong');
    strong.textContent = `${label}: `;
    paragraph.append(strong, value);
    return paragraph;
}

function statusLine(freshness: FreshnessClass): HTMLElement {
    const info = FRESHNESS[freshness] ?? FRESHNESS.necunoscut;
    const paragraph = document.createElement('p');
    paragraph.style.cssText = 'display:flex;align-items:center;gap:6px;margin:8px 0;font-weight:600';
    const dot = document.createElement('span');
    dot.style.cssText = `width:12px;height:12px;border-radius:50%;background:${info.color}`;
    paragraph.append(dot, `${info.label} (${info.description})`);
    return paragraph;
}

function popupButton(label: string, color: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.style.cssText = `padding:6px 12px;border:none;border-radius:4px;background:${color};color:#fff;cursor:pointer`;
    button.addEventListener('click', onClick);
    return button;
}

// continutul popup-ului din stratul cu stoc
export function buildStockPopup(graphic: Graphic | null | undefined, handlers: PopupHandlers): HTMLElement {
    const attributes: Attributes = graphic?.attributes ?? {};
    const root = document.createElement('div');

    root.append(line('Adresa', attributes['address'] || 'necunoscuta'));
    root.append(line('Program', attributes['is_nonstop'] ? 'non-stop' : attributes['opening_hours'] || 'necunoscut'));
    root.append(statusLine(attributes['freshness_class']));

    if (attributes['last_report_at']) {
        const source = attributes['is_pharmacist_confirmed'] ? 'confirmat de farmacist' : 'raportat de pacienti';
        const count = attributes['report_count'];
        root.append(line('Ultimul raport', `${formatTimeAgo(attributes['last_report_at'])}, ${source}`));
        root.append(line('Incredere', `${Math.round(attributes['confidence'] * 100)}% (${count} ${count === 1 ? 'raport' : 'rapoarte'})`));
    } else {
        root.append(line('Ultimul raport', 'niciun raport in ultimele 72 de ore'));
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;margin-top:8px';

    // butonul Traseu apare doar daca stim coordonatele farmaciei
    const geometry = graphic?.geometry;
    if (geometry?.type === 'point' && geometry.latitude != null && geometry.longitude != null) {
        const destination: RouteDestination = {
            id: attributes['id'],
            name: attributes['name'],
            lat: geometry.latitude,
            lon: geometry.longitude,
        };
        actions.append(popupButton('Traseu', '#1565c0', () => handlers.onRoute(destination)));
    }
    actions.append(
        popupButton('Raporteaza stocul', '#00796b', () =>
            handlers.onReport({ id: attributes['id'], name: attributes['name'] }),
        ),
    );
    root.append(actions);

    return root;
}
