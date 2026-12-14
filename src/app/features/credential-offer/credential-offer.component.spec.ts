import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { axe, toHaveNoViolations } from 'jest-axe';
import QRCode from 'qrcode';
import { CredentialOfferComponent } from './credential-offer.component';
import { CredentialOfferService, MAX_QR_PAYLOAD_CHARS } from './credential-offer.service';
import { OfferFlowService } from './offer-flow.service';
import { MobileLayout, OPEN_WALLET } from '../../core/layout/mobile-layout';
import { JourneyExitService } from '../../core/journey/journey-exit.service';
import { PortalConfigService } from '../../core/config/portal-config.service';

expect.extend(toHaveNoViolations);

// `qrcode` hace codificación PNG real (zlib) con latencia de E/S real: se
// mockea para aislar la pantalla de la librería.
jest.mock('qrcode', () => ({
  __esModule: true,
  default: { toDataURL: jest.fn().mockResolvedValue('data:image/png;base64,mocked') },
}));

const ONBOARDING_URL = 'https://wallet.sandbox.dev.eudistack.net/t/Zk3q9Xw2Lp7Rt4Vb8Nc1Ha';
const LONG_URL = `https://wallet.example/${'x'.repeat(MAX_QR_PAYLOAD_CHARS)}`;

function catalog(lang: string): Record<string, string> {
  return JSON.parse(readFileSync(join(__dirname, '../../../assets/i18n', `${lang}.json`), 'utf-8')) as Record<
    string,
    string
  >;
}

/** Las regiones con rol `status`: el explícito y el implícito de `<output>` (HTML-AAM). */
const statusRegions = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>('output, [role="status"]'));

describe('CredentialOfferComponent', () => {
  let fixture: ComponentFixture<CredentialOfferComponent>;
  let service: CredentialOfferService;
  let flow: { enter: jest.Mock; newCode: jest.Mock; declareSaved: jest.Mock; typeName: WritableSignal<string | null> };
  let mobile: WritableSignal<boolean>;
  let openWallet: jest.Mock;

  beforeEach(() => {
    (QRCode.toDataURL as jest.Mock).mockClear().mockResolvedValue('data:image/png;base64,mocked');
    flow = {
      enter: jest.fn().mockResolvedValue(undefined),
      newCode: jest.fn().mockResolvedValue(undefined),
      renew: jest.fn().mockResolvedValue(undefined),
      checkSaved: jest.fn().mockResolvedValue(false),
      declareSaved: jest.fn().mockResolvedValue('saved'),
      typeName: signal<string | null>(null),
    };
    mobile = signal(false);
    openWallet = jest.fn();
    TestBed.configureTestingModule({
      imports: [CredentialOfferComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: PortalConfigService, useValue: { config: () => null } },
        { provide: MobileLayout, useValue: { mobile } },
        { provide: OPEN_WALLET, useValue: openWallet },
        { provide: JourneyExitService, useValue: { exiting: signal(false), exit: jest.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ requestId: 'r2' }) } } },
      ],
    });
    TestBed.overrideComponent(CredentialOfferComponent, {
      set: { providers: [{ provide: OfferFlowService, useValue: flow }] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', catalog('es'));
    translate.use('es');
    service = TestBed.inject(CredentialOfferService);
  });

  afterEach(() => {
    service.reset();
    fixture?.nativeElement.remove();
  });

  async function render(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(CredentialOfferComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function present(seconds: number, url = ONBOARDING_URL): void {
    service.present({ url, expiresAt: Date.now() + seconds * 1000 });
  }

  function buttonWith(element: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);
  }

  /** Como con el teclado: el botón recibe el foco y se pulsa. */
  function click(element: HTMLElement, text: string): void {
    const button = buttonWith(element, text)!;
    button.focus();
    button.click();
    fixture.detectChanges();
  }

  /** The choice cards hold a title and a description: they are found by the start of their text. */
  function card(element: HTMLElement, title: string): HTMLButtonElement | undefined {
    return Array.from(element.querySelectorAll('[data-testid="where-choice"] button')).find((b) =>
      b.textContent?.trim().startsWith(title),
    ) as HTMLButtonElement | undefined;
  }

  /** Desktop: «En mi móvil» shows the QR. */
  function chooseMobile(element: HTMLElement): void {
    const button = card(element, 'En mi móvil')!;
    button.focus();
    button.click();
    fixture.detectChanges();
  }

  const dialog = (element: HTMLElement) => element.querySelector('[role="dialog"]');

  it('asks the flow for the offer when the screen opens', async () => {
    await render();

    expect(flow.enter).toHaveBeenCalledTimes(1);
    expect(flow.enter).toHaveBeenCalledWith('r2');
  });

  it('wireframes, Navegación: QR shows "Paso 3 de 3" above its title', async () => {
    const element = await render();

    expect(element.querySelector('[data-testid="step-indicator"]')?.textContent?.trim()).toBe('Paso 3 de 3');
  });

  it('wireframes, QR: the title names the attestation the service gives', async () => {
    flow.typeName.set('DoctorID');
    present(582);

    const element = await render();
    chooseMobile(element);

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Guarda tu DoctorID en tu cartera');
  });

  it('QR (generando): shows the waiting notice', async () => {
    service.startLoading();

    const element = await render();

    const status = statusRegions(element);
    expect(status).toHaveLength(1);
    expect(status[0].textContent).toContain('Preparamos tu acreditación');
  });

  describe('on a computer', () => {
    it('asks where to keep it before the QR, with two equal cards and the note', async () => {
      flow.typeName.set('DoctorID');
      present(582);

      const element = await render();

      expect(element.querySelector('h1')?.textContent?.trim()).toBe('¿Dónde quieres tener tu DoctorID?');
      const cards = Array.from(element.querySelectorAll<HTMLButtonElement>('[data-testid="where-choice"] button'));
      expect(cards.map((c) => c.querySelector('span')?.textContent?.trim())).toEqual(['En mi móvil', 'En este ordenador']);
      expect(cards[0].textContent).toContain('Escanearás un código QR con la cámara.');
      expect(cards[1].textContent).toContain('Solo si entras en este ordenador con tu propio usuario.');
      expect(cards[0].className).toBe(cards[1].className);
      expect(element.textContent).toContain('Tu DoctorID quedará protegido con la llave de acceso que crees allí.');
      expect(element.querySelector('img[width="280"]')).toBeNull();
      expect(element.querySelector('[data-testid="save-steps"]')).toBeNull();
      expect(buttonWith(element, 'Ya lo he guardado')).toBeUndefined();
      expect(openWallet).not.toHaveBeenCalled();
    });

    it('falls back to «acreditación» in the choice title when the service gives no name', async () => {
      present(582);

      const element = await render();

      expect(element.querySelector('h1')?.textContent?.trim()).toBe('¿Dónde quieres tener tu acreditación?');
    });

    it('«En mi móvil» shows the QR view and moves the focus to its title', async () => {
      present(582);
      const element = await render();

      chooseMobile(element);

      expect(element.querySelector('[data-testid="where-choice"]')).toBeNull();
      expect(element.querySelector('img[width="280"]')).not.toBeNull();
      expect(document.activeElement).toBe(element.querySelector('h1'));
      expect(element.querySelector('h1')?.textContent?.trim()).toBe('Guarda tu acreditación en tu cartera');
    });

    it('«Cambiar dónde guardarlo» goes back to the choice, with the focus on its title', async () => {
      present(582);
      const element = await render();
      chooseMobile(element);

      click(element, 'Cambiar dónde guardarlo');

      expect(element.querySelector('[data-testid="where-choice"]')).not.toBeNull();
      expect(element.querySelector('img[width="280"]')).toBeNull();
      expect(document.activeElement).toBe(element.querySelector('h1'));
    });

    it('the old link «¿Prefieres guardarlo en este ordenador?» and the notice are gone', async () => {
      present(582);
      const element = await render();
      chooseMobile(element);

      expect(element.textContent).not.toContain('¿Prefieres guardar');
      expect(dialog(element)).toBeNull();
      expect(buttonWith(element, 'Cambiar dónde guardarlo')).toBeDefined();
    });

    it('«En este ordenador» opens the wallet at once, with no notice, and keeps the choice on screen', async () => {
      present(582);
      const element = await render();

      card(element, 'En este ordenador')!.click();

      expect(dialog(element)).toBeNull();
      expect(openWallet).toHaveBeenCalledWith(ONBOARDING_URL);
      expect(element.querySelector('[data-testid="where-choice"]')).not.toBeNull();
    });

    it('AC-02, AC-14: the QR is the main action and there is no link to copy', async () => {
      present(582);

      const element = await render();
      chooseMobile(element);

      expect(element.querySelector('h1')?.textContent?.trim()).toBe('Guarda tu acreditación en tu cartera');
      const steps = Array.from(element.querySelectorAll('[data-testid="save-steps"] li')).map((li) => li.textContent?.trim());
      expect(steps).toEqual([
        'Abre la cámara de tu móvil.',
        'Apunta a este código QR.',
        'Sigue los pasos en tu móvil.',
      ]);
      expect(QRCode.toDataURL).toHaveBeenCalledWith(ONBOARDING_URL, expect.anything());
      expect(element.querySelector('img[width="280"]')).not.toBeNull();
      expect(element.querySelector('app-credential-offer-url-box')).toBeNull();
      expect(element.querySelector('input[readonly]')).toBeNull();
      expect(element.querySelector('a[href]')).toBeNull();
    });

    it('AC-02: shows the time left as mm:ss', async () => {
      present(582);

      const element = await render();
      chooseMobile(element);

      expect(element.querySelector('[role="timer"]')?.textContent).toContain('El código QR caduca en 09:42');
    });

    it('UX CGCOM punto 3: the first time it opens the address and remembers it; the second time it asks for a new one first', async () => {
      sessionStorage.clear();
      const tab = { opener: {}, location: { replace: jest.fn() }, close: jest.fn() };
      const open = jest.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
      present(582);
      const element = await render();

      card(element, 'En este ordenador')!.click();
      expect(openWallet).toHaveBeenCalledTimes(1);
      expect(flow.renew).not.toHaveBeenCalled();

      card(element, 'En este ordenador')!.click();
      await Promise.resolve();

      expect(openWallet).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith('about:blank', '_blank');
      expect(flow.renew).toHaveBeenCalledWith('r2');
      open.mockRestore();
      sessionStorage.clear();
    });

    it('UX CGCOM punto 7: while the code is shown it asks every few seconds whether the wallet saved it', async () => {
      // The interval runs outside the zone; its callback is taken and run here, without waiting for it.
      const ticks: (() => void)[] = [];
      const every = jest.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
        if (ms === CredentialOfferComponent.SAVED_CHECK_INTERVAL_MS) {
          ticks.push(fn);
        }
        return 0 as unknown as ReturnType<typeof setInterval>;
      }) as typeof setInterval);
      try {
        present(582);
        const element = await render();
        chooseMobile(element);
        expect(flow.checkSaved).not.toHaveBeenCalled();
        expect(element.querySelector('[data-testid="auto-continue"]')).not.toBeNull();

        ticks.forEach((tick) => tick());

        expect(flow.checkSaved).toHaveBeenCalledWith('r2');
      } finally {
        every.mockRestore();
      }
    });

    it('UX CGCOM punto 7: it also asks on the choice screen and after choosing the computer', async () => {
      const ticks: (() => void)[] = [];
      const every = jest.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
        if (ms === CredentialOfferComponent.SAVED_CHECK_INTERVAL_MS) {
          ticks.push(fn);
        }
        return 0 as unknown as ReturnType<typeof setInterval>;
      }) as typeof setInterval);
      try {
        present(582);
        const element = await render();
        expect(element.querySelector('[data-testid="where-choice"]')).not.toBeNull();

        ticks.forEach((tick) => tick());
        await Promise.resolve();
        expect(flow.checkSaved).toHaveBeenCalledTimes(1);

        card(element, 'En este ordenador')!.click();
        fixture.detectChanges();
        ticks.forEach((tick) => tick());
        await Promise.resolve();
        expect(flow.checkSaved).toHaveBeenCalledTimes(2);
      } finally {
        every.mockRestore();
      }
    });

    it('AC-05: without QR, opening the wallet becomes the main button and opens the wallet at once', async () => {
      present(582, LONG_URL);
      const element = await render();
      chooseMobile(element);

      expect(element.textContent).toContain('No hemos podido crear el código QR.');
      expect(element.querySelector('app-credential-offer-url-box')).toBeNull();
      click(element, 'Abrir en mi cartera');

      expect(dialog(element)).toBeNull();
      expect(openWallet).toHaveBeenCalledWith(LONG_URL);
    });

    it('AC-05: when the QR fails to generate, behaves as without QR', async () => {
      (QRCode.toDataURL as jest.Mock).mockRejectedValue(new Error('too much data'));
      present(582);

      const element = await render();
      chooseMobile(element);

      expect(element.querySelector('img[width="280"]')).toBeNull();
      expect(element.textContent).toContain('No hemos podido crear el código QR.');
      expect(buttonWith(element, 'Abrir en mi cartera')).toBeDefined();
    });
  });

  describe('on a phone', () => {
    beforeEach(() => mobile.set(true));

    it('AC-13: «Abrir en mi cartera» goes first, in the same tab, with the QR address and no notice', async () => {
      present(582);

      const element = await render();

      const open = element.querySelector('a[href]') as HTMLAnchorElement;
      expect(element.querySelector('h1')?.textContent?.trim()).toBe('Guarda tu acreditación en tu cartera');
      expect(open.textContent?.trim()).toBe('Abrir en mi cartera');
      expect(open.getAttribute('href')).toBe(ONBOARDING_URL);
      expect(open.hasAttribute('target')).toBe(false);
      expect(open.compareDocumentPosition(element.querySelector('img[width="280"]')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(element.textContent).toContain('¿Tienes tu cartera en otro móvil u ordenador? Escanea este código QR:');
      expect(element.querySelector('[data-testid="where-choice"]')).toBeNull();
      expect(buttonWith(element, 'Cambiar dónde guardarlo')).toBeUndefined();
    });
  });

  describe('expired', () => {
    it.each([false, true])('AC-06: dims the QR and offers only a new code (phone: %s)', async (onPhone) => {
      mobile.set(onPhone);
      present(-1);

      const element = await render();
      if (!onPhone) {
        chooseMobile(element);
      }

      expect(element.querySelector('img[width="280"]')?.classList).toContain('opacity-30');
      expect(statusRegions(element).map((s) => s.textContent).join()).toContain('El código QR ha caducado.');
      expect(element.querySelector('a[href]')).toBeNull();
      expect(element.querySelector('app-credential-offer-url-box')).toBeNull();
      expect(element.querySelector('[role="timer"]')).toBeNull();
    });

    it('AC-06: while the address is valid there is no «Pedir un código QR nuevo»', async () => {
      present(582);

      const element = await render();

      expect(buttonWith(element, 'Pedir un código QR nuevo')).toBeUndefined();
    });

    it('EUD-286 AC-06, EUD-359 AC-07: «Pedir un código QR nuevo» asks the flow for a new code', async () => {
      present(-1);
      const element = await render();
      chooseMobile(element);

      click(element, 'Pedir un código QR nuevo');

      expect(flow.newCode).toHaveBeenCalledTimes(1);
      expect(flow.newCode).toHaveBeenCalledWith('r2');
    });
  });

  describe('Ya lo he guardado (AD-10, FR-16)', () => {
    it('AC-05: on a computer it is the main action, with the countdown before it and the discreet change link after it', async () => {
      present(582);
      const element = await render();
      chooseMobile(element);
      const saved = buttonWith(element, 'Ya lo he guardado')!;
      const link = buttonWith(element, 'Cambiar dónde guardarlo')!;

      expect(saved.className).toContain('bg-brand-secondary');
      expect(link.className).not.toContain('bg-brand-secondary');
      expect(saved.compareDocumentPosition(link)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(element.querySelector('[role="timer"]')!.compareDocumentPosition(saved)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('AC-12: on a phone «Abrir en mi cartera» goes first and «Ya lo he guardado» is the secondary one, after the QR', async () => {
      mobile.set(true);
      present(582);
      const element = await render();
      const open = element.querySelector('a[href]') as HTMLAnchorElement;
      const saved = buttonWith(element, 'Ya lo he guardado')!;

      expect(open.compareDocumentPosition(saved)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(element.querySelector('img[width="280"]')!.compareDocumentPosition(saved)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(saved.className).not.toContain('bg-brand-secondary');
    });

    it.each([false, true])('AC-05: asks the flow to declare the request of the route saved (phone: %s)', async (onPhone) => {
      mobile.set(onPhone);
      present(582);
      const element = await render();
      if (!onPhone) {
        chooseMobile(element);
      }

      click(element, 'Ya lo he guardado');

      expect(flow.declareSaved).toHaveBeenCalledTimes(1);
      expect(flow.declareSaved).toHaveBeenCalledWith('r2');
    });

    it('EC-07: a second click while it is being declared does nothing', async () => {
      flow.declareSaved.mockReturnValue(new Promise(() => undefined));
      present(582);
      const element = await render();
      chooseMobile(element);

      click(element, 'Ya lo he guardado');
      buttonWith(element, 'Ya lo he guardado')!.click();

      expect(flow.declareSaved).toHaveBeenCalledTimes(1);
      expect(buttonWith(element, 'Ya lo he guardado')!.disabled).toBe(true);
    });

    it('ES-03: when the declaration failed, says it could not be recorded in an aria-live region, and the holder can press it again', async () => {
      flow.declareSaved.mockResolvedValueOnce('failed').mockResolvedValueOnce('saved');
      present(582);
      const element = await render();
      chooseMobile(element);
      const region = element.querySelector('[data-testid="save-failed"]')!;
      expect(region.getAttribute('aria-live')).toBe('polite');
      expect(region.textContent?.trim()).toBe('');

      click(element, 'Ya lo he guardado');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('[data-testid="save-failed"]')).toBe(region);
      expect(region.textContent).toContain('No hemos podido anotarlo. Inténtalo de nuevo.');
      expect(buttonWith(element, 'Ya lo he guardado')!.disabled).toBe(false);

      click(element, 'Ya lo he guardado');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(flow.declareSaved).toHaveBeenCalledTimes(2);
      expect(region.textContent?.trim()).toBe('');
    });

    it('when the interceptor handled it (409, 410), shows no message and the button works again', async () => {
      flow.declareSaved.mockResolvedValue('handled');
      present(582);
      const element = await render();
      chooseMobile(element);

      click(element, 'Ya lo he guardado');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('[data-testid="save-failed"]')!.textContent?.trim()).toBe('');
      expect(buttonWith(element, 'Ya lo he guardado')!.disabled).toBe(false);
    });

    it('NFR-5: has no accessibility violations with the failure message shown', async () => {
      flow.declareSaved.mockResolvedValue('failed');
      present(582);
      const element = await render();
      chooseMobile(element);
      click(element, 'Ya lo he guardado');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(await axe(element)).toHaveNoViolations();
    });

    it('is still there with the code expired: the holder may have saved it just before', async () => {
      present(-1);

      const element = await render();
      chooseMobile(element);

      expect(buttonWith(element, 'Ya lo he guardado')).toBeDefined();
    });

    it('AC-12: there is no «He terminado»', async () => {
      present(582);

      const element = await render();
      chooseMobile(element);

      expect(element.textContent).not.toContain('He terminado');
    });

    it('the demo actions are gone', async () => {
      present(582);

      const element = await render();
      chooseMobile(element);

      expect(buttonWith(element, 'Cancelar')).toBeUndefined();
      expect(element.textContent).not.toContain('Marcar como completado');
    });
  });

  it('W5: leaving QR, for any reason, forgets the address with the ticket', async () => {
    present(582);
    await render();

    fixture.destroy();

    expect(service.address()).toBeNull();
  });

  it('N14: no element has an accessible name that hides its visible text', async () => {
    mobile.set(true);
    present(582);

    const element = await render();

    // Icon-only controls (the X of the step) need their aria-label; a control with visible text must not hide it.
    const labelled = Array.from(element.querySelectorAll('a[aria-label], button[aria-label]'));
    expect(labelled.filter((el) => el.textContent?.trim())).toEqual([]);
  });

  it.each(['es', 'en'])('NFR-2: has every QR text in %s', (lang) => {
    const texts = catalog(lang);
    const keys = Object.keys(catalog('es')).filter((key) => key.startsWith('credentialOffer.'));

    keys.forEach((key) => expect(texts[key]).toBeTruthy());
  });

  it.each([
    ['generating', false, () => service.startLoading()],
    ['ready on a computer', false, () => present(582)],
    ['ready on a phone', true, () => present(582)],
    ['without QR', false, () => present(582, LONG_URL)],
    ['expired', false, () => present(-1)],
  ])('NFR-3: has no accessibility violations while %s', async (_state, onPhone, setUp) => {
    mobile.set(onPhone);
    setUp();

    const element = await render();
    if (!onPhone && _state !== 'generating') {
      chooseMobile(element);
    }

    expect(await axe(element)).toHaveNoViolations();
  });

  it('NFR-3: has no accessibility violations on the choice screen', async () => {
    present(582);
    const element = await render();

    expect(await axe(element)).toHaveNoViolations();
  });
});
