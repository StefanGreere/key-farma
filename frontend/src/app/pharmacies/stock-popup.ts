import { FRESHNESS, FreshnessClass } from '../stock/freshness';
import { formatTimeAgo } from '../stock/time-ago';

// farmacia pentru care se deschide formularul de raportare
export interface ReportTarget {
    id: number;
    name: string;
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

// continutul popup-ului din stratul cu stoc
export function buildStockPopup(attributes: Attributes, onReport: (target: ReportTarget) => void): HTMLElement {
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

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Raporteaza stocul';
    button.style.cssText =
        'margin-top:8px;padding:6px 12px;border:none;border-radius:4px;background:#00796b;color:#fff;cursor:pointer';
    button.addEventListener('click', () => onReport({ id: attributes['id'], name: attributes['name'] }));
    root.append(button);

    return root;
}