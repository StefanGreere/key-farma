import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../auth/auth.service';
import { Medication, medicationLabel } from '../../medications/medication.models';
import { ReportTarget } from '../../pharmacies/stock-popup';
import { StockReport, StockReportService, StockStatus } from '../stock-report.service';

@Component({
    selector: 'app-stock-report-form',
    imports: [RouterLink],
    templateUrl: './stock-report-form.html',
    styleUrl: './stock-report-form.css',
})
export class StockReportForm {
    protected readonly auth = inject(AuthService);
    private readonly reports = inject(StockReportService);

    readonly pharmacy = input.required<ReportTarget>();
    readonly medication = input.required<Medication>();
    readonly reported = output<StockReport>();
    readonly closed = output<void>();

    protected readonly sending = signal(false);
    protected readonly error = signal<string | null>(null);
    protected readonly done = signal<StockReport | null>(null);
    protected readonly medicationLabel = medicationLabel;

    constructor() {
        // alta farmacie sau alt medicament: formularul porneste de la zero
        effect(() => {
            this.pharmacy();
            this.medication();
            untracked(() => {
                this.done.set(null);
                this.error.set(null);
            });
        });
    }

    protected submit(status: StockStatus): void {
        this.sending.set(true);
        this.error.set(null);
        this.reports.create(this.pharmacy().id, this.medication().id, status).subscribe({
            next: (report) => {
                this.sending.set(false);
                this.done.set(report);
                this.reported.emit(report);
            },
            error: (error: unknown) => {
                this.sending.set(false);
                this.error.set(this.describeError(error));
            },
        });
    }

    private describeError(error: unknown): string {
        if (error instanceof HttpErrorResponse) {
            if (error.status === 0) {
                return 'Serverul nu raspunde. Incearca mai tarziu.';
            }
            if (error.status === 401) {
                this.auth.logout();
                return 'Sesiunea a expirat. Autentifica-te din nou.';
            }
            if (error.status === 403) {
                return 'Contul tau nu poate trimite rapoarte de stoc.';
            }
            return error.error?.error ?? 'Raportul nu a putut fi trimis.';
        }
        return 'Raportul nu a putut fi trimis.';
    }
}