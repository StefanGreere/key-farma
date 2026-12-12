import { Component, computed, input, output } from '@angular/core';

import { RouteOption, formatMinutes } from '../routing';

export type RouteState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'done'; option: RouteOption; candidates: number }
    | { status: 'error'; message: string };

@Component({
    selector: 'app-route-panel',
    templateUrl: './route-panel.html',
    styleUrl: './route-panel.css',
})
export class RoutePanel {
    readonly state = input.required<RouteState>();
    readonly requested = output<void>();
    readonly cleared = output<void>();

    protected readonly formatMinutes = formatMinutes;

    protected readonly done = computed(() => {
        const state = this.state();
        return state.status === 'done' ? state : null;
    });

    protected readonly errorMessage = computed(() => {
        const state = this.state();
        return state.status === 'error' ? state.message : null;
    });
}