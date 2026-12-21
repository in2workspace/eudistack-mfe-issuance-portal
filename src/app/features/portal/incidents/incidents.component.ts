import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Incident, IncidentsApi } from '../../../core/api/generated/journey';
import { PortalConfigService } from '../../../core/config/portal-config.service';
import { hasSupportEmail } from '../../../core/config/support-details';
import { INCIDENT_SENT_PATH } from './incident-sent.route';
import { IncidentSentStore } from './incident-sent.store';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

/** Tipos de incidencia del contrato, en el orden del formulario. */
const INCIDENT_TYPES: readonly Incident.TypeEnum[] = ['technical', 'access', 'credentials', 'other'];

/** Obligatorio con texto: un campo solo con espacios cuenta como vacío, igual que en el servicio. */
function requiredText(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() === '' ? { required: true } : null;
}

/**
 * Ayuda (prd.md §3.2, wireframes, Ayuda): el titular envía una incidencia al
 * soporte de su tenant con `POST /incidents`, sin identificarse. Si el envío
 * falla, se le avisa y se conserva lo escrito. Al lado, los datos de soporte
 * de `GET /config`.
 */
@Component({
  selector: 'app-incidents',
  imports: [ReactiveFormsModule, TranslateModule, ConfirmDialogComponent],
  templateUrl: './incidents.component.html',
})
export class IncidentsComponent {
  private readonly router = inject(Router);
  private readonly incidents = inject(IncidentsApi);
  private readonly portalConfig = inject(PortalConfigService);
  private readonly sent = inject(IncidentSentStore);

  protected readonly types = INCIDENT_TYPES;

  /** Longitudes máximas del contrato (`Incident`). */
  protected readonly maxLength = { name: 200, phone: 30, subject: 200, description: 5000 } as const;

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [requiredText, Validators.maxLength(this.maxLength.name)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(this.maxLength.phone)] }),
    type: new FormControl<Incident.TypeEnum | ''>('', { nonNullable: true, validators: [Validators.required] }),
    subject: new FormControl('', { nonNullable: true, validators: [requiredText, Validators.maxLength(this.maxLength.subject)] }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [requiredText, Validators.maxLength(this.maxLength.description)],
    }),
  });

  protected readonly sending = signal(false);
  protected readonly failed = signal(false);

  /** Datos de soporte del tenant; un dato que falta no se muestra. */
  protected readonly support = computed(() => this.portalConfig.config()?.support ?? {});

  protected readonly hasSupportEmail = computed(() => hasSupportEmail(this.support()));

  /** Asks before discarding what the holder wrote (UX CGCOM, punto 2); an empty form leaves at once. */
  protected readonly discardOpen = signal(false);

  onCancel(): Promise<boolean> {
    if (this.form.dirty) {
      this.discardOpen.set(true);
      return Promise.resolve(false);
    }
    return this.router.navigate(['/']);
  }

  protected onKeepWriting(): void {
    this.discardOpen.set(false);
  }

  protected onConfirmDiscard(): Promise<boolean> {
    this.discardOpen.set(false);
    return this.router.navigate(['/']);
  }

  onSubmit(): void {
    if (this.form.invalid || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.failed.set(false);
    this.incidents.sendIncident(this.toIncident()).subscribe({
      next: ({ response_time }) => {
        this.sent.set(response_time);
        void this.router.navigateByUrl(`/${INCIDENT_SENT_PATH}`);
      },
      error: () => {
        // Cualquier fallo (400, 429, 503 o red) muestra el mismo aviso, sin detalles internos.
        this.failed.set(true);
        this.sending.set(false);
      },
    });
  }

  private toIncident(): Incident {
    const { name, email, phone, type, subject, description } = this.form.getRawValue();
    return {
      name,
      email,
      ...(phone.trim() ? { phone } : {}),
      type: type as Incident.TypeEnum,
      subject,
      description,
    };
  }
}
