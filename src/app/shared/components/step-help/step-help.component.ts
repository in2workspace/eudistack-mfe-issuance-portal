import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PortalConfigService } from '../../../core/config/portal-config.service';
import { hasSupportEmail } from '../../../core/config/support-details';
import { INCIDENTS_PATH } from '../../../features/portal/incidents/incident-sent.route';

/**
 * Help at the foot of Correo, Datos and QR (UX CGCOM, punto 4): the tenant's support contact, so a holder stuck
 * in a step with a code or a QR that expires does not have to leave it to find it. It shows the
 * same contact as the other screens: only the support email, never the phone or the schedule (0.5.1). The contact
 * form opens in another tab, so the step is not lost. Nothing without a support email.
 */
@Component({
  selector: 'app-step-help',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (support(); as support) {
      <p class="border-t border-gray-200 pt-4 text-sm text-gray-600" data-testid="step-help">
        <span class="font-medium text-gray-700">{{ 'stepHelp.title' | translate }}</span>
        {{ 'stepHelp.email' | translate: { email: support.email } }}
        <a [routerLink]="formLink" target="_blank" rel="noopener" class="text-brand-accent underline underline-offset-2" data-testid="step-help-form">{{ 'stepHelp.form' | translate }}</a>
      </p>
    }
  `,
})
export class StepHelpComponent {
  private readonly portalConfig = inject(PortalConfigService);
  protected readonly formLink = `/${INCIDENTS_PATH}`;

  protected readonly support = computed(() => {
    const support = this.portalConfig.config()?.support;
    return hasSupportEmail(support) ? support : null;
  });
}
