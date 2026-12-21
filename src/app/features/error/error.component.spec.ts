import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { axe, toHaveNoViolations } from 'jest-axe';
import { BehaviorSubject } from 'rxjs';
import { ErrorComponent } from './error.component';
import { ERROR_REASONS, ErrorReason, RETRY_REASONS } from './error-reason';
import { Journey, JourneyApi } from '../../core/api/generated/journey';
import { ApiProblemError, NETWORK_ERROR } from '../../core/api/api-problem.error';
import { ISSUANCE_PORTAL_ACCESS_TOKEN } from '../../core/api/issuance-portal-api.interceptor';
import { JourneyIssuanceStore } from '../../core/journey/journey-issuance.store';
import { Observable, asyncScheduler, observeOn, of, throwError } from 'rxjs';
import { PortalConfigService, PortalConfigState } from '../../core/config/portal-config.service';
import { TenantLanguageService } from '../../core/branding/tenant-language.service';
import { SESSION_ACTIONS, SessionActions } from '../../core/session/session-actions';
import { PortalConfig, PortalConfigSupport } from '../../core/api/generated/journey';

expect.extend(toHaveNoViolations);

describe('ErrorComponent', () => {
  let fixture: ComponentFixture<ErrorComponent>;
  let router: Router;
  let session: jest.Mocked<SessionActions>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let data: BehaviorSubject<Record<string, unknown>>;
  let load: jest.Mock<Promise<PortalConfigState>>;
  let reloadTexts: jest.Mock;
  const config = signal<PortalConfig | null>(null);
  let withdrawJourney: jest.Mock<Observable<Journey>>;
  let getJourney: jest.Mock<Observable<Journey>>;
  let token: string | null;

  function configWith(support: PortalConfigSupport): PortalConfig {
    return { texts: {}, support, legal_links: {}, wallet_url: 'https://cgcom.example/wallet', assurance_level: 'high' };
  }

  function show(reason: string): HTMLElement {
    params.next(convertToParamMap({ reason }));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function clickAction(): Promise<void> {
    actionButton().click();
    await fixture.whenStable();
  }

  function actionButton(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;
  }

  /** La ruta de configuración no disponible lleva el caso en `data`, sin parámetro. */
  function showConfigUnavailable(): HTMLElement {
    data.next({ reason: 'config-unavailable' });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({}));
    data = new BehaviorSubject<Record<string, unknown>>({});
    load = jest.fn();
    reloadTexts = jest.fn().mockResolvedValue(undefined);
    withdrawJourney = jest.fn().mockReturnValue(of({ state: 'withdrawn', step: 'identified' }));
    getJourney = jest.fn().mockReturnValue(of({ state: 'completed', step: 'offer_obtained', requests: [{ id: 'r1', status: 'available' }] }));
    token = 'access-token';
    session = { restartLogin: jest.fn().mockResolvedValue(undefined), resumeLogin: jest.fn().mockResolvedValue(undefined), discardTokens: jest.fn() };
    config.set(configWith({ email: 'soporte@cgcom.example', phone: '900 000 000', schedule: 'L-V 9-18' }));
    TestBed.configureTestingModule({
      imports: [ErrorComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params, data } },
        { provide: SESSION_ACTIONS, useValue: session },
        { provide: PortalConfigService, useValue: { config, load } },
        { provide: TenantLanguageService, useValue: { reloadTexts } },
        { provide: JourneyApi, useValue: { withdrawJourney, getJourney } },
        { provide: ISSUANCE_PORTAL_ACCESS_TOKEN, useValue: () => token },
      ],
    });
    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ErrorComponent);
  });

  it.each(ERROR_REASONS)('AC-03: %s shows its title, description and action', (reason) => {
    const text = show(reason).textContent ?? '';

    expect(text).toContain(`error.${reason}.title`);
    expect(text).toContain(`error.${reason}.description`);
    expect(text).toContain(`error.${reason}.action`);
  });

  it.each<[ErrorReason, unknown[]]>([
    ['source-unavailable', ['/', 'entitlement']],
    ['session-expired', ['/']],
  ])('AC-03: the action of %s goes to %j', async (reason, target) => {
    show(reason);

    await clickAction();

    expect(router.navigate).toHaveBeenCalledWith(target);
    expect(session.discardTokens).not.toHaveBeenCalled();
  });

  it.each<ErrorReason>(['issuance-failed', 'onboarding-unavailable'])(
    'AC-03, EUD-359: the action of %s goes to the QR of the request whose call failed',
    async (reason) => {
      TestBed.inject(JourneyIssuanceStore).requestConfirmation('r2');
      show(reason);

      await clickAction();

      expect(router.navigate).toHaveBeenCalledWith(['/', 'requests', 'r2', 'offer']);
      expect(session.discardTokens).not.toHaveBeenCalled();
    },
  );

  it.each<ErrorReason>(['issuance-failed', 'onboarding-unavailable'])(
    'EUD-359: the action of %s with nothing in memory (the page was reloaded) goes to the step the journey says',
    async (reason) => {
      show(reason);

      await clickAction();

      expect(router.navigate).toHaveBeenCalledWith(['/', 'requests']);
    },
  );

  it('AC-04: identification-failed takes the holder back to the Verifier login', async () => {
    show('identification-failed');

    await clickAction();

    expect(session.restartLogin).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('EC-07: not-entitled discards the tokens and goes to Inicio', async () => {
    show('not-entitled');

    await clickAction();

    expect(session.discardTokens).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('AC-08: request-saved with requests still pending goes on with Solicitudes, keeping the tokens', async () => {
    show('request-saved');

    await clickAction();

    expect(router.navigate).toHaveBeenCalledWith(['/', 'requests']);
    expect(session.discardTokens).not.toHaveBeenCalled();
    expect(withdrawJourney).not.toHaveBeenCalled();
  });

  it('AC-08: request-saved with nothing pending offers Ir al final, which goes to Final, keeping the tokens', async () => {
    getJourney.mockReturnValue(of({ state: 'completed', step: 'offer_obtained', requests: [{ id: 'r1', status: 'saved' }] }));
    show('request-saved');

    expect(actionButton().textContent).toContain('error.request-saved.actionEnd');
    await clickAction();

    expect(router.navigate).toHaveBeenCalledWith(['/', 'done']);
    expect(session.discardTokens).not.toHaveBeenCalled();
  });

  it('AC-08: request-saved asks the journey only when it is the case shown, and only with a token', () => {
    show('source-unavailable');
    expect(getJourney).not.toHaveBeenCalled();

    token = null;
    show('request-saved');
    expect(getJourney).not.toHaveBeenCalled();
  });

  it('AC-08: if the journey cannot be read, request-saved goes on with Solicitudes, where the guard decides', async () => {
    getJourney.mockReturnValue(throwError(() => new ApiProblemError(NETWORK_ERROR, 0, 'Network error')));
    show('request-saved');

    await clickAction();

    expect(router.navigate).toHaveBeenCalledWith(['/', 'requests']);
  });

  it('the tenant accepts the attestation as a login: not-entitled says a copy needs certificate or DNIe, with the way to sign in again', () => {
    config.set({ ...configWith({ email: 'soporte@cgcom.example' }), login_attestation_scope: 'doctorid' });
    const element = show('not-entitled');

    expect(element.querySelector('[data-testid="copy-needs-certificate"]')?.textContent).toContain('error.not-entitled.copyHint');
    expect(element.querySelector('[data-testid="other-certificate"]')).not.toBeNull();
  });

  it('the tenant only accepts the certificate: not-entitled has no copy hint', () => {
    expect(show('not-entitled').querySelector('[data-testid="copy-needs-certificate"]')).toBeNull();
  });

  it('UX CGCOM: not-entitled offers to sign in again with another certificate and shows the tenant help', async () => {
    const element = show('not-entitled');

    expect(element.querySelector('[data-testid="other-certificate"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="step-help"]')).not.toBeNull();
    const signInAgain = Array.from(element.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('otherCertificate.action'),
    )!;
    signInAgain.click();
    await fixture.whenStable();

    expect(session.restartLogin).toHaveBeenCalled();
  });

  it('AC-10: no help line when the tenant has no support contact', () => {
    config.set(configWith({}));

    expect(show('not-entitled').querySelector('[data-testid="step-help"]')).toBeNull();
  });

  it.each(ERROR_REASONS.filter((reason) => reason !== 'not-entitled'))(
    'AC-10: %s shows neither the help line nor the other certificate',
    (reason) => {
      const element = show(reason);

      expect(element.querySelector('[data-testid="step-help"]')).toBeNull();
      expect(element.querySelector('[data-testid="other-certificate"]')).toBeNull();
    },
  );

  it('UX CGCOM: the main action uses the brand colour of the tenant', () => {
    show('not-entitled');

    expect(actionButton().className).toContain('bg-brand-secondary');
  });

  it.each(ERROR_REASONS)('AC-10: %s shows no code, status or system name', (reason) => {
    const text = show(reason).textContent ?? '';

    expect(text).not.toMatch(/\b[45]\d{2}\b|journey_closed|step_not_allowed|offer_not_renewable|onboarding_unavailable|Verifier|Wallet Unit Service/);
  });

  describe('config-unavailable', () => {
    const loaded: PortalConfigState = { status: 'loaded', config: configWith({}) };

    it('AC-05: takes the case from the route data and shows it with no internal detail', () => {
      const text = showConfigUnavailable().textContent ?? '';

      expect(text).toContain('error.config-unavailable.title');
      expect(text).not.toMatch(/\b[45]\d{2}\b|config_unavailable|GET \/config|Problem/);
    });

    it('AC-05: once GET /config answers, retrying reloads the texts with the tenant ones and goes to Inicio', async () => {
      load.mockResolvedValue(loaded);
      showConfigUnavailable();

      await fixture.componentInstance.onAction();

      expect(reloadTexts).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith(['/']);
    });

    it('AC-05: goes to Inicio only once the tenant texts are in place', async () => {
      let textsLoaded!: () => void;
      reloadTexts.mockReturnValue(new Promise<void>((r) => (textsLoaded = r)));
      load.mockResolvedValue(loaded);
      showConfigUnavailable();

      const retry = fixture.componentInstance.onAction();
      await Promise.resolve();
      await Promise.resolve();
      expect(router.navigate).not.toHaveBeenCalled();

      textsLoaded();
      await retry;
      expect(router.navigate).toHaveBeenCalledWith(['/']);
    });

    it('ES-03: if the tenant texts cannot be reloaded, retrying stays on this case', async () => {
      reloadTexts.mockRejectedValue(new Error('texts'));
      load.mockResolvedValue(loaded);
      showConfigUnavailable();

      await fixture.componentInstance.onAction();
      fixture.detectChanges();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(actionButton().disabled).toBe(false);
    });

    it('ES-03: if it is still unavailable, retrying stays on this case', async () => {
      load.mockResolvedValue({ status: 'unavailable' });
      showConfigUnavailable();

      await fixture.componentInstance.onAction();
      fixture.detectChanges();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(actionButton().disabled).toBe(false);
    });

    it('ES-03: the button is disabled and a second retry is ignored while one is running', async () => {
      let resolve!: (state: PortalConfigState) => void;
      load.mockReturnValue(new Promise((r) => (resolve = r)));
      showConfigUnavailable();

      const first = fixture.componentInstance.onAction();
      fixture.detectChanges();
      expect(actionButton().disabled).toBe(true);
      await fixture.componentInstance.onAction();
      resolve({ status: 'unavailable' });
      await first;

      expect(load).toHaveBeenCalledTimes(1);
    });

    it('has no accessibility violations', async () => {
      expect(await axe(showConfigUnavailable())).toHaveNoViolations();
    });
  });

  it('EC-03: an unknown case renders nothing', () => {
    expect(show('anything').querySelector('main')).toBeNull();
  });

  it('has no accessibility violations', async () => {
    expect(await axe(show('not-entitled'))).toHaveNoViolations();
  });

  /** Con los catálogos reales del producto: lo que ve el titular, no las claves. */
  describe('with the real texts', () => {
    function catalog(lang: string): Record<string, string> {
      return JSON.parse(readFileSync(join(__dirname, '../../../assets/i18n', `${lang}.json`), 'utf-8')) as Record<string, string>;
    }

    function useLanguage(lang: string): void {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(lang, catalog(lang));
      translate.use(lang);
    }

    function textOf(element: HTMLElement, selector: string): string {
      return element.querySelector(selector)?.textContent?.trim() ?? '';
    }

    it.each<[ErrorReason, string, string]>([
      ['config-unavailable', 'Ahora no se puede continuar', 'Volver a intentarlo'],
      ['identification-failed', 'No se ha completado la identificación', 'Volver a intentarlo'],
      ['not-entitled', 'No encontramos tus datos en el registro', 'Volver al inicio'],
      ['source-unavailable', 'Ahora no podemos comprobar tus datos', 'Volver a intentarlo'],
      ['issuance-failed', 'No hemos podido crear tu acreditación', 'Volver a intentarlo'],
      ['onboarding-unavailable', 'No hemos podido preparar tu cartera', 'Pedir un código QR nuevo'],
      ['request-saved', 'Esta acreditación ya está en tu cartera', 'Seguir con mis solicitudes'],
      ['session-expired', 'Tu sesión ha caducado', 'Empezar de nuevo'],
    ])('AC-03: %s shows the title «%s» and the action «%s»', (reason, title, action) => {
      useLanguage('es');

      const element = show(reason);

      expect(textOf(element, 'h1')).toBe(title);
      expect(textOf(element, 'button')).toBe(action);
    });

    it('AC-06: onboarding-unavailable says no attestation has been issued', () => {
      useLanguage('es');

      expect(textOf(show('onboarding-unavailable'), 'p')).toContain('Tu acreditación aún no está creada');
    });

    it('AC-08: request-saved says there is nothing else to do with that request', () => {
      useLanguage('es');

      expect(textOf(show('request-saved'), 'p')).toContain('No tienes que hacer nada más con esta solicitud');
    });

    it('AC-10: not-entitled shows the tenant support email, never the phone or the schedule (0.5.1)', () => {
      useLanguage('es');

      const support = show('not-entitled').querySelector('[data-testid="step-help"]')?.textContent ?? '';

      expect(support).toContain('soporte@cgcom.example');
      expect(support).not.toContain('900 000 000');
      expect(support).not.toContain('L-V 9-18');
    });

    describe.each(['es', 'en'])('in %s', (lang) => {
      it.each(ERROR_REASONS)('AC-10: %s shows no code, status, system name or untranslated key', (reason) => {
        useLanguage(lang);

        const text = show(reason).textContent ?? '';

        expect(text.trim().length).toBeGreaterThan(0);
        expect(text).not.toMatch(
          /\b[45]\d{2}\b|journey_closed|step_not_allowed|offer_not_renewable|onboarding_unavailable|config_unavailable|not_entitled|issuance_(rejected|unavailable)|authentic_source|Verifier|Wallet Unit Service|GET \/|POST \/|\bProblem\b|error\.|\{\{/,
        );
      });
    });
  });

  describe('AC-17 (EUD-286): Volver al inicio en los casos con reintento', () => {
    function homeButton(element: HTMLElement): HTMLButtonElement | undefined {
      return Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'error.backHome');
    }

    /** Un error HTTP llega siempre de forma asíncrona, como aquí. */
    function failsLikeHttp(error: ApiProblemError): Observable<never> {
      return throwError(() => error).pipe(observeOn(asyncScheduler));
    }

    async function goHome(element: HTMLElement): Promise<void> {
      homeButton(element)!.click();
      await fixture.whenStable();
    }

    it.each(RETRY_REASONS)('%s offers «Volver al inicio» under the main action', (reason) => {
      const element = show(reason);

      const buttons = Array.from(element.querySelectorAll('button')).map((b) => b.textContent?.trim());
      expect(buttons).toEqual([`error.${reason}.action`, 'error.backHome']);
    });

    it.each(ERROR_REASONS.filter((reason) => !RETRY_REASONS.includes(reason) && reason !== 'config-unavailable'))(
      '%s, whose main action already goes to Inicio, does not offer it',
      (reason) => {
        expect(homeButton(show(reason))).toBeUndefined();
      },
    );

    it('config-unavailable does not offer it', () => {
      expect(homeButton(showConfigUnavailable())).toBeUndefined();
    });

    it('withdraws the journey, discards the tokens, forgets the pending call and goes to Inicio, without confirmation', async () => {
      const store = TestBed.inject(JourneyIssuanceStore);
      store.requestConfirmation('r1');
      const element = show('source-unavailable');

      await goHome(element);

      expect(withdrawJourney).toHaveBeenCalledTimes(1);
      expect(session.discardTokens).toHaveBeenCalledTimes(1);
      expect(store.pending()).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith(['/']);
      expect(element.querySelector('[role="dialog"]')).toBeNull();
    });

    it('without Access Token (identification not completed) only discards and goes to Inicio', async () => {
      token = null;

      await goHome(show('identification-failed'));

      expect(withdrawJourney).not.toHaveBeenCalled();
      expect(session.discardTokens).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith(['/']);
    });

    it('if the withdrawal fails, discards the tokens and goes to Inicio anyway', async () => {
      withdrawJourney.mockReturnValue(failsLikeHttp(new ApiProblemError(NETWORK_ERROR, 0, 'Network error')));
      const store = TestBed.inject(JourneyIssuanceStore);
      store.requestConfirmation('r1');

      await goHome(show('issuance-failed'));

      expect(store.pending()).toBeNull();
      expect(session.discardTokens).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith(['/']);
    });

    it('with a 410 leaves the session expired case to the journey interceptor', async () => {
      withdrawJourney.mockReturnValue(failsLikeHttp(new ApiProblemError('journey_closed', 410, 'Journey closed')));
      const store = TestBed.inject(JourneyIssuanceStore);
      store.requestConfirmation('r1');

      await goHome(show('onboarding-unavailable'));

      expect(store.pending()).toBeNull();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it.each(RETRY_REASONS)('NFR-3: %s with «Volver al inicio» has no accessibility violations', async (reason) => {
      expect(await axe(show(reason))).toHaveNoViolations();
    });

    it('is disabled while going home, so a second click does nothing', () => {
      withdrawJourney.mockReturnValue(new Observable<Journey>());
      const element = show('source-unavailable');

      homeButton(element)!.click();
      fixture.detectChanges();
      homeButton(element)!.click();

      expect(withdrawJourney).toHaveBeenCalledTimes(1);
      expect(homeButton(element)!.disabled).toBe(true);
    });

    it.each([
      ['es', 'Volver al inicio'],
      ['en', 'Back to start'],
    ])('NFR-2: has the «Volver al inicio» text in %s', (lang, text) => {
      const catalog = JSON.parse(readFileSync(join(__dirname, '../../../assets/i18n', `${lang}.json`), 'utf-8')) as Record<
        string,
        string
      >;

      expect(catalog['error.backHome']).toBe(text);
    });
  });
});
