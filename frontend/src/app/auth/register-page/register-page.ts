import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
    AbstractControl,
    FormBuilder,
    ReactiveFormsModule,
    ValidationErrors,
    Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';

import { environment } from '../../../environments/environment';
import { AuthService } from '../auth.service';

type RegisterRole = 'pacient' | 'farmacist';

interface PharmacyOption {
    oid: number;
    label: string;
}

// validator la nivel de formular, cele doua parole trebuie sa coincida
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
    const password = group.get('password')?.value;
    const confirmPassword = group.get('confirmPassword')?.value;
    return password === confirmPassword ? null : { passwordsMismatch: true };
}

@Component({
    selector: 'app-register-page',
    imports: [ReactiveFormsModule, RouterLink],
    templateUrl: './register-page.html',
    styleUrl: './register-page.css',
})
export class RegisterPage {
    private readonly auth = inject(AuthService);
    private readonly fb = inject(FormBuilder);

    protected readonly form = this.fb.nonNullable.group(
        {
            fullName: ['', [Validators.required, Validators.maxLength(80)]],
            email: ['', [Validators.required, Validators.email, Validators.maxLength(120)]],
            password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
            confirmPassword: ['', Validators.required],
            role: ['pacient' as RegisterRole],
            pharmacyOid: this.fb.control<number | null>(null),
        },
        { validators: passwordsMatch },
    );

    protected readonly pharmacies = signal<PharmacyOption[]>([]);
    protected readonly pharmaciesLoading = signal(false);
    protected readonly loading = signal(false);
    protected readonly errorMessage = signal<string | null>(null);
    protected readonly registeredRole = signal<RegisterRole | null>(null);

    constructor() {
        // cand se schimba rolul, campul farmacie devine obligatoriu sau dispare
        this.form.controls.role.valueChanges
            .pipe(takeUntilDestroyed())
            .subscribe((role) => this.onRoleChange(role));
    }

    protected submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        this.loading.set(true);
        this.errorMessage.set(null);
        const value = this.form.getRawValue();

        this.auth
            .register({
                email: value.email,
                password: value.password,
                full_name: value.fullName,
                role: value.role,
                pharmacy_arcgis_oid: value.role === 'farmacist' ? value.pharmacyOid : null,
            })
            .subscribe({
                next: () => {
                    this.loading.set(false);
                    this.registeredRole.set(value.role);
                },
                error: (error: unknown) => {
                    this.errorMessage.set(this.describeError(error));
                    this.loading.set(false);
                },
            });
    }

    private onRoleChange(role: RegisterRole): void {
        const pharmacy = this.form.controls.pharmacyOid;
        if (role === 'farmacist') {
            pharmacy.setValidators(Validators.required);
            void this.loadPharmacies();
        } else {
            pharmacy.clearValidators();
            pharmacy.setValue(null);
        }
        pharmacy.updateValueAndValidity();
    }

    // lista farmaciilor vine direct din Feature Layer-ul ArcGIS, ordonata dupa nume
    private async loadPharmacies(): Promise<void> {
        if (this.pharmacies().length > 0 || this.pharmaciesLoading()) {
            return;
        }
        this.pharmaciesLoading.set(true);
        try {
            const layer = new FeatureLayer({ url: environment.pharmaciesLayerUrl });
            await layer.load();
            const oidField = layer.objectIdField;
            const result = await layer.queryFeatures({
                where: '1=1',
                outFields: [oidField, 'name', 'address'],
                returnGeometry: false,
                orderByFields: ['name'],
            });
            this.pharmacies.set(
                result.features.map((feature) => {
                    const name = feature.attributes['name'] as string;
                    const address = feature.attributes['address'] as string | null;
                    return {
                        oid: feature.attributes[oidField] as number,
                        label: address ? `${name} - ${address}` : name,
                    };
                }),
            );
        } catch {
            this.errorMessage.set('Nu am putut incarca lista de farmacii.');
        } finally {
            this.pharmaciesLoading.set(false);
        }
    }

    private describeError(error: unknown): string {
        if (error instanceof HttpErrorResponse) {
            if (error.status === 0) {
                return 'Serverul nu raspunde. Incearca mai tarziu.';
            }
            if (error.status === 409) {
                return 'Exista deja un cont cu acest email.';
            }
            return error.error?.error ?? 'A aparut o eroare. Incearca din nou.';
        }
        return error instanceof Error ? error.message : 'A aparut o eroare. Incearca din nou.';
    }
}