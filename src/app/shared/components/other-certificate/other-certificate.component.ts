import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EntitlementOutcomeStore } from '../../../core/journey/entitlement-outcome.store';
import { SESSION_ACTIONS } from '../../../core/session/session-actions';

/**
 * «¿Has entrado con otro certificado?» on the screens that say the register does not know the holder or that their
 * data does not match (UX CGCOM): a holder with more than one certificate in the browser may have picked the wrong
 * one. The browser keeps the certificate it chose until all its windows close, so the text says so. «Volver a
 * entrar» forgets what Comprobación left in memory and goes back to the login.
 */
@Component({
  selector: 'app-other-certificate',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="w-full rounded-md bg-gray-50 p-3 text-left text-sm text-gray-600" data-testid="other-certificate">
      <p>{{ 'otherCertificate.text' | translate }}</p>
      <button
        type="button"
        (click)="onSignInAgain()"
        class="mt-2 text-sm font-medium text-brand-accent underline hover:opacity-80"
      >
        {{ 'otherCertificate.action' | translate }}
      </button>
    </div>
  `,
})
export class OtherCertificateComponent {
  private readonly session = inject(SESSION_ACTIONS);
  private readonly outcome = inject(EntitlementOutcomeStore);

  protected onSignInAgain(): void {
    this.outcome.clear();
    void this.session.restartLogin();
  }
}
