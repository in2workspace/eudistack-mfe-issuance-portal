import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { JourneyApi } from '../api/generated/journey';
import { SESSION_ACTIONS } from '../session/session-actions';
import { JourneyIssuanceStore } from './journey-issuance.store';
import { isJourneyClosed } from './journey-navigator';

/**
 * Leaves the portal from a step: withdraws the journey and discards the tokens, as Cancelar does in
 * Correo and Datos (design.md §3.1, punto 7). The request is not touched: a new session gets it again.
 * Used by the QR step, which had no way out (UX CGCOM, punto 2).
 */
@Injectable({ providedIn: 'root' })
export class JourneyExitService {
  private readonly journeyApi = inject(JourneyApi);
  private readonly router = inject(Router);
  private readonly session = inject(SESSION_ACTIONS);
  private readonly store = inject(JourneyIssuanceStore);

  readonly exiting = signal(false);

  exit(): void {
    if (this.exiting()) {
      return;
    }
    this.exiting.set(true);
    this.journeyApi
      .withdrawJourney()
      .pipe(finalize(() => this.exiting.set(false)))
      .subscribe({
        next: () => this.leave(),
        error: (error: unknown) => (isJourneyClosed(error) ? this.store.clear() : this.leave()),
      });
  }

  private leave(): void {
    this.store.clear();
    this.session.discardTokens();
    void this.router.navigate(['/']);
  }
}
