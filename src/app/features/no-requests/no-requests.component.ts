import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { EntitlementOutcomeStore } from '../../core/journey/entitlement-outcome.store';
import { StepHelpComponent } from '../../shared/components/step-help/step-help.component';

/**
 * Sin solicitudes (wireframes, Sin solicitudes; prd.md FR-18): el titular
 * consta en la fuente sin ninguna solicitud. Dice que todavía no tiene
 * ninguna y quién la pide, con la ayuda del tenant al pie. El recorrido ya está
 * retirado y los tokens descartados por Comprobación. Solo se muestra con lo
 * que Comprobación dejó en memoria (`heldOutcomeGuard`).
 */
@Component({
  selector: 'app-no-requests',
  imports: [TranslatePipe, StepHelpComponent],
  templateUrl: './no-requests.component.html',
})
export class NoRequestsComponent {
  private readonly router = inject(Router);
  private readonly outcome = inject(EntitlementOutcomeStore);
  /** «Volver al inicio»: olvida lo que había en memoria y va a Inicio. */
  protected onHome(): void {
    this.outcome.clear();
    void this.router.navigate(['/']);
  }
}
