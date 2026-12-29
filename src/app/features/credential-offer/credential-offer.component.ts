import { Component, ElementRef, NgZone, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import QRCode from 'qrcode';
import { CredentialOfferService, MAX_QR_PAYLOAD_CHARS } from './credential-offer.service';
import { AUTO_RENEWAL_LEAD_SECONDS, OfferFlowService } from './offer-flow.service';
import { formatCountdown } from '../../shared/format-countdown';
import { REQUEST_ID_PARAM } from '../../core/journey/journey-paths';
import { MobileLayout, OPEN_WALLET } from '../../core/layout/mobile-layout';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { StepHelpComponent } from '../../shared/components/step-help/step-help.component';
import { StepIndicatorComponent } from '../../shared/components/step-indicator/step-indicator.component';
import { JourneyExitService } from '../../core/journey/journey-exit.service';
import { markOpened, wasOpened } from './opened-addresses';

/**
 * Paso QR (wireframes, QR; design.md §3.3 y AD-5). Estados de
 * `CredentialOfferService.status()`: generando, listo, sin QR y caducado (QR
 * atenuado y «Crear un código QR nuevo»). La cuenta atrás va hasta la
 * caducidad que da el servicio. La oferta la pide `OfferFlowService` al
 * entrar. La ruta la protege `journeyStepGuard`.
 *
 * «Ya lo he guardado» es la acción principal de la pantalla (AD-10); no hay
 * botón para terminar. En el móvil, abrir la cartera va antes del QR, sin
 * aviso. En el ordenador, antes del QR se elige dónde guardarla: «En mi
 * móvil» (el QR) o «En este ordenador» (abre la cartera aquí, sin aviso
 * aparte: la elección lo sustituye, y pasa a «Sigue en tu cartera»). Sin QR, abrir la cartera es el botón
 * principal (prd.md FR-07).
 */
@Component({
  selector: 'app-credential-offer',
  imports: [NgTemplateOutlet, TranslateModule, ConfirmDialogComponent, StepIndicatorComponent, StepHelpComponent],
  providers: [OfferFlowService],
  templateUrl: './credential-offer.component.html',
})
export class CredentialOfferComponent implements OnInit, OnDestroy {
  private readonly service = inject(CredentialOfferService);
  private readonly flow = inject(OfferFlowService);
  private readonly openWallet = inject(OPEN_WALLET);
  /** La solicitud de la ruta (design.md AD-9). */
  private readonly requestId = inject(ActivatedRoute).snapshot.paramMap.get(REQUEST_ID_PARAM) ?? '';

  private readonly layout = inject(MobileLayout);
  protected readonly mobile = this.layout.mobile;
  /** The second place card: «En esta tableta» on a tablet, «En este ordenador» otherwise. */
  protected readonly here = computed<'tablet' | 'computer'>(() => (this.layout.device() === 'tablet' ? 'tablet' : 'computer'));
  protected readonly typeName = this.flow.typeName;
  protected readonly copy = this.flow.copy;
  /** The holder opened the address, in the phone or in this computer: the QR gives way to «Sigue en…». */
  protected readonly opened = this.flow.opened;
  /** The line under the QR says it renews by itself. */
  protected readonly autoRenews = this.flow.autoRenews;
  protected readonly status = this.service.status;
  protected readonly address = computed(() => this.service.address()?.url ?? null);
  protected readonly countdown = computed(() => formatCountdown(this.service.remainingSeconds()));
  protected readonly qrDataUrl = signal<string | null>(null);
  /** El QR no se ha podido generar: se muestran el botón y el enlace igualmente (ac.md AC-05). */
  protected readonly qrFailed = signal(false);
  protected readonly withoutQr = computed(() => this.status() === 'ready-without-qr' || this.qrFailed());
  /** Ordenador: dónde guardarla. «choosing» es la pantalla de elegir; «phone», el QR; «computer», la cartera abierta aquí. */
  protected readonly choice = signal<'choosing' | 'phone' | 'computer'>('choosing');
  /** The address «En este ordenador» opened in another tab. */
  private readonly openedHere = signal<string | null>(null);
  /**
   * What the computer shows. «computer» lasts while the address opened here is the current one: if the portal renewed
   * it, nobody had opened it (the other tab did not get to the wallet), so the choice comes back.
   */
  protected readonly place = computed(() =>
    this.choice() === 'computer' && this.address() !== this.openedHere() ? 'choosing' : this.choice(),
  );
  /**
   * «Sigue en…»: the service says the address was opened, or it was just opened with «En este ordenador», without
   * waiting for the service to say so. Expired and not opened, the button for a new code is shown instead.
   */
  protected readonly waiting = computed(
    () => this.opened() || (!this.mobile() && this.place() === 'computer' && this.status() !== 'expired'),
  );
  /** It was opened with «En este ordenador» (another tab of this browser), not with the phone. */
  protected readonly openedByThisComputer = computed(() => {
    const url = this.address();
    return this.waiting() && !this.mobile() && url !== null && (this.place() === 'computer' || wasOpened(url));
  });
  /** The dialog «¿Empezar con otro código?» and what comes after it. `null`: closed. */
  protected readonly restart = signal<'code' | 'computer' | null>(null);
  private readonly titleEl = viewChild<ElementRef<HTMLElement>>('titleEl');
  private titleFocusPending = false;
  private readonly document = inject(DOCUMENT);
  /** Salir from the QR step (UX CGCOM, punto 2): same confirmation as Cancelar in Correo and Datos. */
  protected readonly journeyExit = inject(JourneyExitService);
  protected readonly exitOpen = signal(false);

  protected onExitRequested(): void {
    this.exitOpen.set(true);
  }

  protected onKeepGoing(): void {
    this.exitOpen.set(false);
  }

  protected onConfirmExit(): void {
    this.exitOpen.set(false);
    this.journeyExit.exit();
  }
  protected readonly saving = signal(false);
  /** La declaración falló por red o por el servicio: se dice y se puede volver a pulsar. */
  protected readonly saveFailed = signal(false);

  constructor() {
    // «Sigue en…» comes and goes by itself, when the service says the address was opened or a new code replaces it:
    // focus moves to the new title, as with any other change of view.
    let wasWaitingBefore = false;
    effect(() => {
      const waiting = this.waiting();
      if (waiting !== wasWaitingBefore) {
        wasWaitingBefore = waiting;
        this.titleFocusPending = true;
      }
    });
    // Shortly before the address expires, the portal asks for a new one by itself, if nobody opened it.
    effect((onCleanup) => {
      const address = this.service.address();
      if (!address) {
        return;
      }
      const delay = address.expiresAt - AUTO_RENEWAL_LEAD_SECONDS * 1000 - Date.now();
      if (address.expiresAt <= Date.now()) {
        return;
      }
      // Outside Angular's zone, like the saved check: the zone only gets in when the renewal is asked.
      const timer = this.zone.runOutsideAngular(() =>
        setTimeout(() => this.zone.run(() => void this.flow.autoRenew(this.requestId)), Math.max(delay, 0)),
      );
      onCleanup(() => clearTimeout(timer));
    });
    // When the view changes (choice <-> QR), focus moves to the new title, so a screen reader announces it.
    effect(() => {
      const title = this.titleEl();
      if (title && this.titleFocusPending) {
        this.titleFocusPending = false;
        title.nativeElement.focus();
      }
    });
    // El QR se genera para cada dirección que cabe en él, y se conserva
    // (atenuado) cuando caduca.
    effect(() => {
      const url = this.address();
      this.qrDataUrl.set(null);
      this.qrFailed.set(false);
      if (url && url.length <= MAX_QR_PAYLOAD_CHARS) {
        QRCode.toDataURL(url, { width: 280, errorCorrectionLevel: 'H', margin: 2 }).then(
          (dataUrl) => this.qrDataUrl.set(dataUrl),
          () => this.qrFailed.set(true),
        );
      }
    });
  }

  /** How often the QR asks whether the wallet saved the attestation (UX CGCOM, punto 7). */
  static readonly SAVED_CHECK_INTERVAL_MS = 4000;
  private savedCheck: ReturnType<typeof setInterval> | undefined;
  private checking = false;
  private readonly zone = inject(NgZone);

  ngOnInit(): void {
    void this.flow.enter(this.requestId);
    // Outside Angular's zone: a timer that never ends would keep the app from ever being stable. Each check
    // goes back into the zone, so what it changes is rendered.
    this.zone.runOutsideAngular(() => {
      this.savedCheck = setInterval(() => this.zone.run(() => this.checkSaved()),
        CredentialOfferComponent.SAVED_CHECK_INTERVAL_MS);
    });
  }

  ngOnDestroy(): void {
    this.stopSavedCheck();
    this.service.reset();
  }

  /** While the code is shown, asks whether the wallet saved it; the portal goes on by itself when it did. */
  private checkSaved(): void {
    const showing = this.status() === 'ready' || this.status() === 'ready-without-qr';
    // Once opened, the check goes on after the address expires: the phone may still be saving it.
    if (this.checking || this.saving() || !(showing || (this.opened() && this.status() !== 'loading'))) {
      return;
    }
    this.checking = true;
    void this.flow.checkSaved(this.requestId).then((saved) => {
      this.checking = false;
      if (saved) {
        this.stopSavedCheck();
      }
    });
  }

  private stopSavedCheck(): void {
    if (this.savedCheck !== undefined) {
      clearInterval(this.savedCheck);
      this.savedCheck = undefined;
    }
  }

  onNewCode(): void {
    void this.flow.newCode(this.requestId);
  }

  /** «En mi móvil»: shows the QR. */
  onChoosePhone(): void {
    this.titleFocusPending = true;
    this.choice.set('phone');
  }

  /** «Elegir otro dispositivo»: back to the choice. */
  onChangeWhere(): void {
    this.titleFocusPending = true;
    this.choice.set('choosing');
  }

  /**
   * «En este ordenador», and the button without a QR: opens the wallet in this computer (new tab) at once, because
   * the choice replaces the personal computer notice, and goes on to «Sigue en tu cartera». An address already
   * opened is single use (UX CGCOM, punto 3): a new one is needed, and that voids what is open in the phone or in
   * the other tab, so the holder confirms first and the view stays until then.
   */
  onOpenOnThisComputer(): void {
    const url = this.address();
    if (!url) {
      return;
    }
    if (!wasOpened(url) && !this.opened()) {
      this.showOpenedHere(url);
      this.openWallet(url);
      return;
    }
    this.restart.set('computer');
  }

  private showOpenedHere(url: string): void {
    markOpened(url);
    this.openedHere.set(url);
    this.choice.set('computer');
  }

  /** «Algo ha fallado: empezar con otro código»: asks first, because it voids what is open elsewhere. */
  onAskForAnotherCode(): void {
    this.restart.set('code');
  }

  /** «Seguir esperando». */
  onKeepWaiting(): void {
    this.restart.set(null);
  }

  /** «Crear un código QR nuevo»: only now is a new offer asked, as the holder (no `only_if_unopened`). */
  onConfirmRestart(): void {
    const then = this.restart();
    this.restart.set(null);
    if (then === 'computer') {
      this.openOnThisComputerWithNewAddress();
    } else if (then === 'code') {
      this.titleFocusPending = true;
      if (!this.mobile()) {
        this.choice.set('choosing');
      }
      void this.flow.renew(this.requestId);
    }
  }

  private openOnThisComputerWithNewAddress(): void {
    const url = this.address();
    if (!url) {
      return;
    }
    // A new address, then the wallet. The tab is opened now, inside the click, so the browser does not block it;
    // it gets the address after.
    const tab = this.document.defaultView?.open('about:blank', '_blank') ?? null;
    void this.flow.renew(this.requestId).then(() => {
      const fresh = this.address();
      if (tab && fresh && fresh !== url && isHttps(fresh)) {
        this.showOpenedHere(fresh);
        tab.opener = null;
        tab.location.replace(fresh);
      } else {
        tab?.close();
      }
    });
  }

  /** Phone: same tab. An address already opened is renewed first (UX CGCOM, punto 3). */
  onOpenOnPhone(event: Event): void {
    const url = this.address();
    if (!url) {
      return;
    }
    if (!wasOpened(url)) {
      markOpened(url);
      return; // the link follows its href
    }
    event.preventDefault();
    void this.flow.renew(this.requestId).then(() => {
      const fresh = this.address();
      if (fresh && fresh !== url && isHttps(fresh)) {
        markOpened(fresh);
        this.document.location.assign(fresh);
      }
    });
  }

  /** «Ya lo he guardado» (AD-10): declara guardada la solicitud y sigue; si no ha podido, se puede volver a pulsar. */
  onSaved(): void {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.saveFailed.set(false);
    void this.flow.declareSaved(this.requestId).then((result) => {
      if (result !== 'saved') {
        this.saving.set(false);
      }
      this.saveFailed.set(result === 'failed');
    });
  }
}

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
