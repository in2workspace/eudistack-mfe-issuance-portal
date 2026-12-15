import { Component, ElementRef, NgZone, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import QRCode from 'qrcode';
import { CredentialOfferService, MAX_QR_PAYLOAD_CHARS } from './credential-offer.service';
import { OfferFlowService } from './offer-flow.service';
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
 * atenuado y «Generar un código nuevo»). La cuenta atrás va hasta la
 * caducidad que da el servicio. La oferta la pide `OfferFlowService` al
 * entrar. La ruta la protege `journeyStepGuard`.
 *
 * «Ya lo he guardado» es la acción principal de la pantalla (AD-10); no hay
 * botón para terminar. En el móvil, abrir la cartera va antes del QR, sin
 * aviso. En el ordenador, antes del QR se elige dónde guardarla: «En mi
 * móvil» (el QR) o «En este ordenador» (abre la cartera aquí, sin aviso
 * aparte: la elección lo sustituye). Sin QR, abrir la cartera es el botón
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

  protected readonly mobile = inject(MobileLayout).mobile;
  protected readonly typeName = this.flow.typeName;
  protected readonly status = this.service.status;
  protected readonly address = computed(() => this.service.address()?.url ?? null);
  protected readonly countdown = computed(() => formatCountdown(this.service.remainingSeconds()));
  protected readonly qrDataUrl = signal<string | null>(null);
  /** El QR no se ha podido generar: se muestran el botón y el enlace igualmente (ac.md AC-05). */
  protected readonly qrFailed = signal(false);
  protected readonly withoutQr = computed(() => this.status() === 'ready-without-qr' || this.qrFailed());
  /** Ordenador: dónde guardarla. «choosing» es la pantalla de elegir; «phone», el QR; «computer», la cartera abierta aquí. */
  protected readonly choice = signal<'choosing' | 'phone' | 'computer'>('choosing');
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
    if (this.checking || this.saving() || (this.status() !== 'ready' && this.status() !== 'ready-without-qr')) {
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

  /** «En este ordenador»: the choice replaces the personal computer notice, so it opens the wallet at once. */
  onChooseThisComputer(): void {
    this.choice.set('computer');
    this.onOpenOnThisComputer();
  }

  /** Opens the wallet in this computer (new tab). An address already opened is renewed first (UX CGCOM, punto 3). */
  onOpenOnThisComputer(): void {
    const url = this.address();
    if (!url) {
      return;
    }
    if (!wasOpened(url)) {
      markOpened(url);
      this.openWallet(url);
      return;
    }
    // The address was already opened and is single use (UX CGCOM, punto 3): a new one, then the wallet.
    // The tab is opened now, inside the click, so the browser does not block it; it gets the address after.
    const tab = this.document.defaultView?.open('about:blank', '_blank') ?? null;
    void this.flow.renew(this.requestId).then(() => {
      const fresh = this.address();
      if (tab && fresh && fresh !== url && isHttps(fresh)) {
        markOpened(fresh);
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
