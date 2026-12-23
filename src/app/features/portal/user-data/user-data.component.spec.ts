import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { axe, toHaveNoViolations } from 'jest-axe';
import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { UserDataComponent } from './user-data.component';
import { ApiProblemError, NETWORK_ERROR } from '../../../core/api/api-problem.error';
import { EntitlementApi } from '../../../core/api/generated/authentic-source';
import { AttestationPreview, Journey, JourneyApi, JourneyRequest } from '../../../core/api/generated/journey';
import { StepBackService } from '../../../shared/components/step-indicator/step-back.service';
import { JourneyIssuanceStore } from '../../../core/journey/journey-issuance.store';
import { JourneyNavigator } from '../../../core/journey/journey-navigator';
import { SESSION_ACTIONS } from '../../../core/session/session-actions';
import { PortalConfigService } from '../../../core/config/portal-config.service';

expect.extend(toHaveNoViolations);

const PREVIEW: AttestationPreview = {
  type_name: 'DoctorID',
  fields: [
    { label: 'Nombre', value: 'María García López' },
    { label: 'Número de colegiado', value: '282801234' },
  ],
};

function catalog(lang: string): Record<string, string> {
  return JSON.parse(readFileSync(join(__dirname, '../../../../assets/i18n', `${lang}.json`), 'utf-8')) as Record<
    string,
    string
  >;
}

/** Las regiones con rol `status`: el explícito y el implícito de `<output>` (HTML-AAM). */
const statusRegions = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>('output, [role="status"]'));

describe('UserDataComponent', () => {
  let fixture: ComponentFixture<UserDataComponent>;
  let getJourney: jest.Mock<Observable<Journey>>;
  let withdrawJourney: jest.Mock<Observable<Journey>>;
  let discardTokens: jest.Mock;
  let toSessionExpired: jest.Mock;
  let toCurrentStep: jest.Mock;
  let disputeRequestData: jest.Mock<Observable<void>>;
  let navigate: jest.SpyInstance;
  let store: JourneyIssuanceStore;

  beforeEach(() => {
    getJourney = jest.fn();
    withdrawJourney = jest.fn();
    discardTokens = jest.fn();
    toSessionExpired = jest.fn().mockResolvedValue(true);
    toCurrentStep = jest.fn().mockResolvedValue(true);
    disputeRequestData = jest.fn();
    TestBed.configureTestingModule({
      imports: [UserDataComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: PortalConfigService, useValue: { config: () => null } },
        { provide: JourneyApi, useValue: { getJourney, withdrawJourney } },
        { provide: JourneyNavigator, useValue: { toSessionExpired, toCurrentStep } },
        { provide: EntitlementApi, useValue: { disputeRequestData } },
        { provide: SESSION_ACTIONS, useValue: { restartLogin: jest.fn(), discardTokens } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ requestId: 'r2' }) } } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', catalog('es'));
    translate.use('es');
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store = TestBed.inject(JourneyIssuanceStore);
  });

  const requests = (target: JourneyRequest = { id: 'r2', status: 'available', attestation: PREVIEW }): JourneyRequest[] => [
    { id: 'r1', status: 'available', attestation: { type_name: 'Otra', fields: [{ label: 'Otro', value: 'otro valor' }] } },
    target,
  ];

  function create(list: JourneyRequest[] = requests()): void {
    getJourney.mockReturnValue(
      of({
        state: 'in_progress',
        step: 'email_verified',
        email_verification: {
          email: 'maria@example.org',
          verified: true,
          resend_available_at: new Date().toISOString(),
          sends_left: 2,
        },
        requests: list,
      }),
    );
    fixture = TestBed.createComponent(UserDataComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.nativeElement.remove();
    TestBed.inject(StepBackService).clear();
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const button = (label: string): HTMLButtonElement =>
    // By accessible name: its text, or its aria-label when it only shows an icon (the X of Cancelar).
    Array.from(element().querySelectorAll('button')).find((b) => (b.textContent?.trim() || b.getAttribute('aria-label')) === label)!;

  function click(label: string): void {
    button(label).click();
    fixture.detectChanges();
  }

  it('wireframes, Navegación: Datos shows "Paso 2 de 3" above its title', () => {
    create();

    expect(element().querySelector('[data-testid="step-indicator"]')?.textContent?.trim()).toBe('Paso 2 de 3');
  });

  it('while GET /journey answers, shows the waiting notice as a status region and no data', () => {
    getJourney.mockReturnValue(NEVER);
    fixture = TestBed.createComponent(UserDataComponent);
    fixture.detectChanges();

    const status = statusRegions(element());
    expect(status).toHaveLength(1);
    expect(status[0].textContent).toContain(catalog('es')['userData.loading']);
    expect(element().querySelector('dl')).toBeNull();
  });

  describe('data of the request of the route (AD-9)', () => {
    it('AC-24: shows the attestation name and every field of that request as the service gives it', () => {
      create();

      expect(element().textContent).toContain('Datos de tu DoctorID');
      const terms = Array.from(element().querySelectorAll('dt')).map((dt) => dt.textContent?.trim());
      const values = Array.from(element().querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
      expect(terms).toEqual(['Nombre', 'Número de colegiado']);
      expect(values).toEqual(['María García López', '282801234']);
      expect(element().textContent).not.toContain('otro valor');
    });

    it('EC-05: with no fields shows the attestation name and can continue', () => {
      create(requests({ id: 'r2', status: 'available', attestation: { type_name: 'DoctorID', fields: [] } }));

      expect(element().querySelector('dl')).toBeNull();
      expect(element().textContent).toContain('Datos de tu DoctorID');
      expect(button('Son correctos, crear mi DoctorID').disabled).toBe(false);
    });

    it('has no email field: the email is verified in Correo', () => {
      create();

      expect(element().querySelector('input')).toBeNull();
    });

    it.each<[string, JourneyRequest[]]>([
      ['not of the journey', [{ id: 'r1', status: 'available' }]],
      ['saved', requests({ id: 'r2', status: 'saved' })],
      ['not available', requests({ id: 'r2', status: 'not_available', not_available_reason: 'under_review' })],
    ])('EC-07: a request %s goes to the step the journey says', (_name, list) => {
      create(list);

      expect(navigate).toHaveBeenCalledWith(expect.any(Array), { replaceUrl: true });
      expect(element().querySelector('dl')).toBeNull();
    });
  });

  describe('Son correctos, crear mi DoctorID', () => {
    it('goes to the QR of the request, which confirms it', () => {
      create();

      click('Son correctos, crear mi DoctorID');

      expect(navigate).toHaveBeenCalledWith(['/', 'requests', 'r2', 'offer']);
    });

    it('EC-07: a second click while going to QR does not navigate again', () => {
      navigate.mockReturnValue(new Promise(() => undefined));
      create();

      button('Son correctos, crear mi DoctorID').click();
      button('Son correctos, crear mi DoctorID').click();

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('if QR does not let the holder in, the button works again', async () => {
      navigate.mockResolvedValue(false);
      create();

      button('Son correctos, crear mi DoctorID').click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(button('Son correctos, crear mi DoctorID').disabled).toBe(false);
    });
  });

  describe('Mis datos no son correctos (FR-15, AD-11)', () => {
    const problem = (type: string, status: number): Observable<never> =>
      throwError(() => new ApiProblemError(type, status, type));

    it('AC-06: reports the request of the route with no confirmation first, and no data of the holder', () => {
      disputeRequestData.mockReturnValue(of(undefined));
      create();

      click('Mis datos no son correctos');

      expect(element().querySelector('[role="dialog"]')).toBeNull();
      expect(disputeRequestData).toHaveBeenCalledTimes(1);
      expect(disputeRequestData).toHaveBeenCalledWith('r2');
    });

    it('AC-06: on 204 shows the notice: corrected at the source, the request stays open, with Volver a mis solicitudes and Salir', () => {
      disputeRequestData.mockReturnValue(of(undefined));
      create();

      click('Mis datos no son correctos');

      expect(element().querySelector('h1')?.textContent).toBe('Tus datos se corrigen en el registro');
      expect(element().textContent).toContain('vuelve aquí para obtener tu acreditación');
      expect(element().querySelector('dl')).toBeNull();
      expect(button('Volver a mis solicitudes')).toBeDefined();
      expect(button('Salir')).toBeDefined();
    });

    it('AC-06: Volver a mis solicitudes goes to Solicitudes', () => {
      disputeRequestData.mockReturnValue(of(undefined));
      create();
      click('Mis datos no son correctos');

      click('Volver a mis solicitudes');

      expect(navigate).toHaveBeenCalledWith(['/', 'requests']);
    });

    it('AC-06 (UX CGCOM, punto 2): Salir asks first, then withdraws the journey, discards the tokens and goes to Inicio', () => {
      disputeRequestData.mockReturnValue(of(undefined));
      withdrawJourney.mockReturnValue(of({ state: 'withdrawn', step: 'email_verified' }));
      create();
      click('Mis datos no son correctos');

      click('Salir');
      expect(element().querySelector('[role="dialog"]')?.textContent).toContain('¿Salir del portal?');
      expect(withdrawJourney).not.toHaveBeenCalled();

      click('Sí, salir');

      expect(withdrawJourney).toHaveBeenCalledTimes(1);
      expect(discardTokens).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/']);
    });

    it('with a single request the notice has no Volver a mis solicitudes', () => {
      disputeRequestData.mockReturnValue(of(undefined));
      create([{ id: 'r2', status: 'available', attestation: PREVIEW }]);

      click('Mis datos no son correctos');

      expect(button('Volver a mis solicitudes')).toBeUndefined();
      expect(button('Salir')).toBeDefined();
    });

    it.each([
      [NETWORK_ERROR, 0],
      ['unexpected_error', 500],
    ])('ES-03: %s says it could not be recorded and lets the holder try again', (type, status) => {
      disputeRequestData.mockReturnValueOnce(problem(type, status)).mockReturnValueOnce(of(undefined));
      create();

      click('Mis datos no son correctos');

      expect(element().textContent).toContain('No hemos podido anotarlo. Inténtalo de nuevo.');
      expect(element().querySelector('dl')).not.toBeNull();
      expect(navigate).not.toHaveBeenCalled();

      click('Volver a intentarlo');

      expect(disputeRequestData).toHaveBeenCalledTimes(2);
      expect(element().querySelector('h1')?.textContent).toBe('Tus datos se corrigen en el registro');
    });

    it.each([
      ['request_not_found', 404],
      ['request_not_available', 409],
    ])('ES-02: %s goes to the step the journey says', (type, status) => {
      disputeRequestData.mockReturnValue(problem(type, status));
      create();

      click('Mis datos no son correctos');

      expect(toCurrentStep).toHaveBeenCalledTimes(1);
      expect(element().textContent).not.toContain('No se ha podido anotar');
    });

    it.each([
      ['step_not_allowed', 409],
      ['journey_closed', 410],
    ])('ES-08: %s is left to the journey interceptor: no message', (type, status) => {
      disputeRequestData.mockReturnValue(problem(type, status));
      create();

      click('Mis datos no son correctos');

      expect(element().textContent).not.toContain('No se ha podido anotar');
      expect(toCurrentStep).not.toHaveBeenCalled();
    });

    it('sends the notice only once while it is being sent', () => {
      disputeRequestData.mockReturnValue(NEVER);
      create();

      button('Mis datos no son correctos').click();
      button('Mis datos no son correctos').click();

      expect(disputeRequestData).toHaveBeenCalledTimes(1);
    });

    it('NFR-5: the notice has no accessibility violations', async () => {
      disputeRequestData.mockReturnValue(of(undefined));
      create();
      click('Mis datos no son correctos');

      expect(await axe(element())).toHaveNoViolations();
    });

    it('NFR-5: the failure message has no accessibility violations', async () => {
      disputeRequestData.mockReturnValue(problem(NETWORK_ERROR, 0));
      create();
      click('Mis datos no son correctos');

      expect(await axe(element())).toHaveNoViolations();
    });
  });

  describe('resuming a request reported as not correct (EUD-417)', () => {
    const reported: JourneyRequest = { id: 'r2', status: 'not_available', not_available_reason: 'under_review' };

    it('AC-06: a single reported request shows the notice with Salir as its only action', () => {
      // Arrange
      const list = [reported];

      // Act
      create(list);

      // Assert
      const actions = Array.from(element().querySelectorAll('button')).map((b) => b.textContent?.trim() || b.getAttribute('aria-label'));
      expect(element().querySelector('h1')?.textContent).toBe('Tus datos se corrigen en el registro');
      expect(actions).toEqual(['Salir']);
      expect(TestBed.inject(StepBackService).action()).toBeNull();
      expect(disputeRequestData).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('AC-08: Salir, once confirmed, withdraws the journey, discards the tokens and goes to Inicio', () => {
      // Arrange
      withdrawJourney.mockReturnValue(of({ state: 'withdrawn', step: 'email_verified' }));
      create([reported]);

      // Act
      click('Salir');
      click('Sí, salir');

      // Assert
      expect(withdrawJourney).toHaveBeenCalledTimes(1);
      expect(discardTokens).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/']);
    });

    it('AC-09: with several requests the reported one leaves for Solicitudes', () => {
      // Arrange
      const list = requests(reported);

      // Act
      create(list);

      // Assert
      expect(navigate).toHaveBeenCalledWith(['/', 'requests'], { replaceUrl: true });
    });
  });

  describe('going back to the requests (AC-24, wireframes)', () => {
    it('with several requests the way back is only the arrow next to the step, to Solicitudes', () => {
      create();

      expect(button('Volver a mis solicitudes')).toBeUndefined();
      TestBed.inject(StepBackService).action()!();
      expect(navigate).toHaveBeenCalledWith(['/', 'requests']);
    });

    it('«Son correctos, continuar» comes first, with «Mis datos no son correctos» as a link below it', () => {
      create();

      const labels = Array.from(element().querySelectorAll('button')).map((b) => b.textContent?.trim());
      const continueAt = labels.indexOf('Son correctos, crear mi DoctorID');
      expect(continueAt).toBeGreaterThanOrEqual(0);
      expect(labels.indexOf('Mis datos no son correctos')).toBe(continueAt + 1);
    });

    it('with a single request offers neither', () => {
      create([{ id: 'r2', status: 'available', attestation: PREVIEW }]);

      expect(button('Volver a mis solicitudes')).toBeUndefined();
      expect(TestBed.inject(StepBackService).action()).toBeNull();
    });

    it('takes the header back button away when the screen is destroyed', () => {
      create();

      fixture.destroy();

      expect(TestBed.inject(StepBackService).action()).toBeNull();
    });
  });

  describe('GET /journey fails', () => {
    it('a 410 goes to the session expired case', () => {
      getJourney.mockReturnValue(throwError(() => new ApiProblemError('journey_closed', 410, 'Journey closed')));
      fixture = TestBed.createComponent(UserDataComponent);
      fixture.detectChanges();

      expect(toSessionExpired).toHaveBeenCalledTimes(1);
    });

    it('any other failure goes to Inicio', () => {
      getJourney.mockReturnValue(throwError(() => new ApiProblemError(NETWORK_ERROR, 0, 'Network error')));
      fixture = TestBed.createComponent(UserDataComponent);
      fixture.detectChanges();

      expect(navigate).toHaveBeenCalledWith(['/']);
    });
  });

  describe('Cancelar (AC-22)', () => {
    it('asks for confirmation before withdrawing', () => {
      create();

      click('Cancelar');

      expect(element().querySelector('[role="dialog"]')?.textContent).toContain('¿Salir del portal?');
      expect(withdrawJourney).not.toHaveBeenCalled();
    });

    it('«Seguir» closes the notice and calls nothing', () => {
      create();
      click('Cancelar');

      click('Seguir aquí');

      expect(element().querySelector('[role="dialog"]')).toBeNull();
      expect(withdrawJourney).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('«Sí, salir» withdraws the journey, discards the tokens, forgets the pending call and goes to Inicio', () => {
      withdrawJourney.mockReturnValue(of({ state: 'withdrawn', step: 'entitlement_confirmed' }));
      store.requestConfirmation('r2');
      create();
      click('Cancelar');

      click('Sí, salir');

      expect(withdrawJourney).toHaveBeenCalledTimes(1);
      expect(discardTokens).toHaveBeenCalledTimes(1);
      expect(store.pending()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/']);
    });

    it('ES-05: if the withdrawal fails, discards the tokens and goes to Inicio anyway', () => {
      withdrawJourney.mockReturnValue(throwError(() => new ApiProblemError(NETWORK_ERROR, 0, 'Network error')));
      create();
      click('Cancelar');

      click('Sí, salir');

      expect(discardTokens).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/']);
    });

    it('ES-05: with a 410 leaves the navigation to the journey interceptor', () => {
      withdrawJourney.mockReturnValue(throwError(() => new ApiProblemError('journey_closed', 410, 'Journey closed')));
      store.requestConfirmation('r2');
      create();
      click('Cancelar');

      click('Sí, salir');

      expect(navigate).not.toHaveBeenCalled();
      expect(store.pending()).toBeNull();
    });

    it('EC-07: withdraws only once while the withdrawal is running', () => {
      withdrawJourney.mockReturnValue(new Subject<Journey>());
      create();
      click('Cancelar');
      click('Sí, salir');

      click('Cancelar');

      expect(element().querySelector('[role="dialog"]')).toBeNull();
      expect(withdrawJourney).toHaveBeenCalledTimes(1);
    });
  });

  describe('textos y accesibilidad', () => {
    it.each(['es', 'en'])('NFR-2: has every Datos text in %s', (lang) => {
      const texts = catalog(lang);
      const keys = Object.keys(catalog('es')).filter((key) => key.startsWith('userData.'));

      expect(keys.length).toBeGreaterThan(0);
      keys.forEach((key) => expect(texts[key]).toBeTruthy());
    });

    it('NFR-3: has no accessibility violations', async () => {
      create();

      expect(await axe(element())).toHaveNoViolations();
    });

    it('NFR-3: has no accessibility violations with the cancel notice open', async () => {
      create();
      click('Cancelar');

      expect(await axe(element())).toHaveNoViolations();
    });
  });
});
