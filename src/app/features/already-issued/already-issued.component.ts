import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { JourneyApi, JourneyRequest } from '../../core/api/generated/journey';
import { PortalConfigService } from '../../core/config/portal-config.service';
import { JourneyNavigator, isIssuedCopy, isJourneyClosed } from '../../core/journey/journey-navigator';
import { EMAIL_PATH } from '../../core/journey/journey-paths';
import { StepHelpComponent } from '../../shared/components/step-help/step-help.component';

/**
 * Ya la tienes: todas las solicitudes disponibles del titular ya se le emitieron y siguen vigentes. Dice cuándo la
 * guardó, ofrece abrir su cartera (la dirección de la configuración del tenant) y, si la quiere también en otro
 * móvil u ordenador, sigue el flujo normal con Correo, Datos y la oferta. Lee las solicitudes de `GET /journey`,
 * así que recargar la página no la pierde. La ruta la protege `journeyStepGuard`.
 */
@Component({
  selector: 'app-already-issued',
  imports: [TranslatePipe, DatePipe, StepHelpComponent],
  templateUrl: './already-issued.component.html',
})
export class AlreadyIssuedComponent implements OnInit {
  private readonly journeyApi = inject(JourneyApi);
  private readonly navigator = inject(JourneyNavigator);
  private readonly router = inject(Router);
  private readonly portalConfig = inject(PortalConfigService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly issued = signal<JourneyRequest[]>([]);
  protected readonly several = computed(() => this.issued().length > 1);
  protected readonly single = computed(() => (this.issued().length === 1 ? this.issued()[0] : null));
  /** Nombre de la atestación, del primer `attestation.type_name` que traiga alguna solicitud. */
  protected readonly typeName = computed(
    () => this.issued().find((request) => request.attestation?.type_name)?.attestation?.type_name ?? null,
  );
  /** Dirección de la cartera de la configuración del tenant; sin ella no hay botón. */
  protected readonly walletUrl = computed(() => this.portalConfig.config()?.wallet_url ?? null);

  ngOnInit(): void {
    this.journeyApi
      .getJourney()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (journey) => {
          this.issued.set((journey.requests ?? []).filter(isIssuedCopy));
          this.loading.set(false);
        },
        // GET /journey no pasa por el interceptor de 409 y 410 (EUD-287).
        error: (error: unknown) =>
          void (isJourneyClosed(error) ? this.navigator.toSessionExpired() : this.router.navigate(['/'])),
      });
  }

  /** «Guardarlo en otro equipo»: sigue el flujo normal; el correo es el primer paso. */
  protected onCopy(): void {
    void this.router.navigate(['/', EMAIL_PATH]);
  }
}
