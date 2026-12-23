import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { combineLatest, firstValueFrom, map } from 'rxjs';
import { TenantLanguageService } from '../../core/branding/tenant-language.service';
import { PortalConfigService } from '../../core/config/portal-config.service';
import { DONE_PATH, ENTITLEMENT_PATH, REQUESTS_PATH, qrUrl } from '../../core/journey/journey-paths';
import { JourneyApi } from '../../core/api/generated/journey';
import { ISSUANCE_PORTAL_ACCESS_TOKEN } from '../../core/api/issuance-portal-api.interceptor';
import { JourneyIssuanceStore } from '../../core/journey/journey-issuance.store';
import { hasPendingRequests, isJourneyClosed } from '../../core/journey/journey-navigator';
import { SESSION_ACTIONS } from '../../core/session/session-actions';
import { OtherCertificateComponent } from '../../shared/components/other-certificate/other-certificate.component';
import { StepHelpComponent } from '../../shared/components/step-help/step-help.component';
import { ErrorReason, RETRY_REASONS, isErrorReason } from './error-reason';

/**
 * Pantalla de error única (prd.md §3.4, wireframes, Error): título, texto y
 * acción principal de cada caso, sin códigos ni nombres de sistemas. Solo el
 * caso sin derecho ofrece volver a entrar con otro certificado y muestra la
 * ayuda del tenant (UX CGCOM). El caso viene
 * de `error/:reason`, o de `data.reason` en la ruta de configuración no
 * disponible, que no depende de la configuración.
 */
@Component({
  selector: 'app-error',
  imports: [TranslateModule, OtherCertificateComponent, StepHelpComponent],
  templateUrl: './error.component.html',
})
export class ErrorComponent {
  private readonly router = inject(Router);
  private readonly session = inject(SESSION_ACTIONS);
  private readonly portalConfig = inject(PortalConfigService);
  private readonly language = inject(TenantLanguageService);
  private readonly journeyApi = inject(JourneyApi);
  private readonly accessToken = inject(ISSUANCE_PORTAL_ACCESS_TOKEN);
  private readonly issuance = inject(JourneyIssuanceStore);

  private readonly route = inject(ActivatedRoute);

  protected readonly reason = toSignal(
    combineLatest([this.route.paramMap, this.route.data]).pipe(
      map(([params, data]) => params.get('reason') ?? (data['reason'] as unknown)),
      map((reason) => (isErrorReason(reason) ? reason : null)),
    ),
    { initialValue: null },
  );

  protected readonly retrying = signal(false);

  /**
   * El tenant acepta entrar con la atestación (`login_attestation_scope`). Quien entra con ella no trae
   * identificador personal, y el servicio no dice cómo entró el titular: en estos tenants, «No te encontramos»
   * explica también que una copia necesita certificado o DNIe.
   */
  protected readonly acceptsAttestationLogin = computed(
    () => !!this.portalConfig.config()?.login_attestation_scope,
  );

  /** Con la atestación ya guardada: si quedan solicitudes pendientes. `null` mientras se consulta. */
  private readonly pendingLeft = signal<boolean | null>(null);

  /** Clave del texto de la acción principal; «Ya guardada» ofrece seguir con las solicitudes o ir al final. */
  protected readonly actionKey = computed(() => {
    const reason = this.reason();
    return reason === 'request-saved' && this.pendingLeft() === false
      ? 'error.request-saved.actionEnd'
      : `error.${reason}.action`;
  });

  constructor() {
    // Ya guardada no descarta los tokens: el recorrido sigue, y a dónde ir depende de lo que quede pendiente.
    effect(() => {
      if (this.reason() === 'request-saved' && this.accessToken()) {
        this.journeyApi
          .getJourney()
          .subscribe({
            next: (journey) => this.pendingLeft.set(hasPendingRequests(journey)),
            error: () => this.pendingLeft.set(true),
          });
      }
    });
  }

  /** «Volver al inicio» como acción secundaria de los casos con reintento (AC-17). */
  protected readonly canGoHome = computed(() => {
    const reason = this.reason();
    return reason !== null && RETRY_REASONS.includes(reason);
  });

  /**
   * «Volver al inicio» desde un caso con reintento (AC-17): retira el recorrido
   * si hay Access Token, descarta los tokens y olvida el correo, sin pedir
   * confirmación. Si la retirada falla, se descartan igual (design.md §3.1,
   * punto 7); con un 410, la sesión caducada la muestra el interceptor.
   */
  async onGoHome(): Promise<void> {
    if (this.retrying()) {
      return;
    }
    this.retrying.set(true);
    try {
      if (this.accessToken()) {
        try {
          await firstValueFrom(this.journeyApi.withdrawJourney());
        } catch (error: unknown) {
          if (isJourneyClosed(error)) {
            this.issuance.clear();
            return;
          }
        }
      }
      this.issuance.clear();
      this.session.discardTokens();
      await this.router.navigate(['/']);
    } finally {
      this.retrying.set(false);
    }
  }

  async onAction(): Promise<void> {
    const reason = this.reason();
    if (reason === null || this.retrying()) {
      return;
    }
    this.retrying.set(true);
    try {
      await this.actionFor(reason)();
    } finally {
      this.retrying.set(false);
    }
  }

  private actionFor(reason: ErrorReason): () => Promise<unknown> {
    switch (reason) {
      case 'config-unavailable':
        return () => this.retryConfig();
      case 'identification-failed':
        return () => this.session.restartLogin();
      case 'source-unavailable':
        return () => this.router.navigate(['/', ENTITLEMENT_PATH]);
      case 'issuance-failed':
      case 'onboarding-unavailable':
        // QR (generando) repite la llamada que falló con los mismos datos, para la misma
        // solicitud (EUD-286). Sin ella en memoria (la página se recargó), el paso que toque.
        return () => {
          const pending = this.issuance.pending();
          return this.router.navigate(pending ? qrUrl(pending.requestId) : ['/', REQUESTS_PATH]);
        };
      case 'request-saved':
        return () => this.router.navigate(['/', this.pendingLeft() === false ? DONE_PATH : REQUESTS_PATH]);
      case 'not-entitled':
        // El recorrido ya ha terminado o lo ha retirado el servicio (design.md §3.1, punto 7).
        return () => {
          this.session.discardTokens();
          return this.router.navigate(['/']);
        };
      case 'session-expired':
        // Los tokens ya se descartaron al llegar aquí (JourneyNavigator.expireSession).
        return () => this.router.navigate(['/']);
    }
  }

  /**
   * Vuelve a pedir la configuración y, si responde, recarga los textos para
   * añadir los del tenant y va a Inicio. Si no, el titular sigue aquí y puede
   * volver a intentarlo (ES-03).
   */
  private async retryConfig(): Promise<void> {
    try {
      const state = await this.portalConfig.load();
      if (state.status === 'loaded') {
        await this.language.reloadTexts();
        await this.router.navigate(['/']);
      }
    } catch {
      // Sin los textos del tenant no se va a Inicio: el titular puede reintentar.
    }
  }
}
