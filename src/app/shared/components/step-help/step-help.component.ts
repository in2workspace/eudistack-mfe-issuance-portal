import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PortalConfigService } from '../../../core/config/portal-config.service';
import { hasSupportDetails } from '../../../core/config/support-details';

/**
 * Help at the foot of Correo, Datos and QR (UX CGCOM, punto 4): the tenant's support contact, so a holder stuck
 * in a step with a code or a QR that expires does not have to leave it to find it. Nothing without support details.
 */
@Component({
  selector: 'app-step-help',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (support(); as support) {
      <p class="border-t border-gray-200 pt-4 text-sm text-gray-600" data-testid="step-help">
        <span class="font-medium text-gray-700">{{ 'stepHelp.title' | translate }}</span>
        @if (support.phone) {
          {{ 'stepHelp.phone' | translate: { phone: support.phone } }}
        }
        @if (support.schedule) {
          ({{ support.schedule }})
        }
        @if (support.email) {
          {{ (support.phone ? 'stepHelp.orEmail' : 'stepHelp.email') | translate: { email: support.email } }}
        }
      </p>
    }
  `,
})
export class StepHelpComponent {
  private readonly portalConfig = inject(PortalConfigService);

  protected readonly support = computed(() => {
    const support = this.portalConfig.config()?.support;
    return hasSupportDetails(support) ? support : null;
  });
}
