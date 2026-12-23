import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { axe, toHaveNoViolations } from 'jest-axe';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { AlreadyIssuedComponent } from './already-issued.component';
import { ApiProblemError } from '../../core/api/api-problem.error';
import { Journey, JourneyApi, JourneyRequest, PortalConfig } from '../../core/api/generated/journey';
import { PortalConfigService } from '../../core/config/portal-config.service';
import { JourneyExitService } from '../../core/journey/journey-exit.service';
import { JourneyNavigator } from '../../core/journey/journey-navigator';
import { journeyStepGuard } from '../../core/journey/journey-step.guard';
import { routes } from '../../app.routes';

expect.extend(toHaveNoViolations);

function catalog(lang: string): Record<string, string> {
  return JSON.parse(readFileSync(join(__dirname, '../../../assets/i18n', `${lang}.json`), 'utf-8')) as Record<
    string,
    string
  >;
}

const ISSUED: JourneyRequest = {
  id: 'r1',
  status: 'available',
  issued_at: '2026-12-17T10:00:00Z',
  attestation: { type_name: 'DoctorID', fields: [] },
};

describe('AlreadyIssuedComponent', () => {
  let fixture: ComponentFixture<AlreadyIssuedComponent>;
  let getJourney: jest.Mock<Observable<Journey>>;
  let navigate: jest.SpyInstance;
  let config: Partial<PortalConfig> | null;
  let toSessionExpired: jest.Mock;
  let journeyExit: { exiting: WritableSignal<boolean>; exit: jest.Mock };

  beforeEach(() => {
    getJourney = jest.fn();
    toSessionExpired = jest.fn().mockResolvedValue(true);
    journeyExit = { exiting: signal(false), exit: jest.fn() };
    config = { wallet_url: 'https://wallet.example.org', support: { email: 'soporte@example.org' } as PortalConfig['support'] };
    TestBed.configureTestingModule({
      imports: [AlreadyIssuedComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: JourneyApi, useValue: { getJourney } },
        { provide: JourneyNavigator, useValue: { toSessionExpired } },
        { provide: JourneyExitService, useValue: journeyExit },
        { provide: PortalConfigService, useValue: { config: () => config } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', catalog('es'));
    translate.use('es');
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => fixture?.nativeElement.remove());

  function create(requests: JourneyRequest[] = [ISSUED]): void {
    getJourney.mockReturnValue(of({ state: 'in_progress', step: 'entitlement_confirmed', requests }));
    fixture = TestBed.createComponent(AlreadyIssuedComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const button = (label: string): HTMLElement | undefined =>
    Array.from(element().querySelectorAll<HTMLElement>('button, a')).find((b) => b.textContent?.trim() === label);

  it('is a step of the journey, protected by the step guard', () => {
    const screens = routes.find((r) => r.path === '' && r.children)?.children ?? [];

    expect(screens.find((r) => r.path === 'already-issued')?.canActivate).toEqual([journeyStepGuard]);
  });

  it('while GET /journey answers, shows the waiting notice and no text', () => {
    getJourney.mockReturnValue(NEVER);
    fixture = TestBed.createComponent(AlreadyIssuedComponent);
    fixture.detectChanges();

    expect(element().querySelector('output')).not.toBeNull();
    expect(element().querySelector('h1')).toBeNull();
  });

  it('one issued request: says the holder already has it, with the name of the attestation and the date', () => {
    create();

    expect(element().querySelector('h1')?.textContent?.trim()).toBe('Ya tienes tu DoctorID');
    expect(element().textContent).toContain('Se guardó el 17/12/2026. Está en tu cartera.');
    expect(element().textContent).toContain('¿Lo quieres también en otro móvil u ordenador?');
  });

  it('without a type name in the request, the title is generic: the name is never written in the code', () => {
    create([{ id: 'r1', status: 'available', issued_at: '2026-12-17T10:00:00Z' }]);

    expect(element().querySelector('h1')?.textContent?.trim()).toBe('Ya tienes tu acreditación');
  });

  it('never offers Abrir mi cartera: the portal does not know if this device holds the wallet', () => {
    create();

    expect(button('Abrir mi cartera')).toBeUndefined();
    expect(element().querySelector('a[href="https://wallet.example.org"]')).toBeNull();
    expect(button('Guardarlo en otro equipo')).toBeDefined();
  });

  it('Guardarlo en otro equipo goes on with the normal flow, at the email step', () => {
    create();

    button('Guardarlo en otro equipo')!.click();

    expect(navigate).toHaveBeenCalledWith(['/', 'email']);
  });

  it('Salir ends the journey at once: nothing is pending, so it does not ask', () => {
    create();

    button('Salir')!.click();
    fixture.detectChanges();

    expect(journeyExit.exit).toHaveBeenCalledTimes(1);
    expect(element().querySelector('[role="dialog"]')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Salir is disabled while the journey is being closed', () => {
    create();

    journeyExit.exiting.set(true);
    fixture.detectChanges();

    expect((button('Salir') as HTMLButtonElement).disabled).toBe(true);
  });

  it('several issued requests: lists each one with its date, and the issued group only', () => {
    create([
      { ...ISSUED, id: 'r1', organization: 'Colegio de Madrid', display_identifier: '28/123456' },
      { ...ISSUED, id: 'r2', organization: 'Colegio de Toledo', display_identifier: '45/654321', issued_at: '2026-12-10T10:00:00Z' },
      { id: 'r3', status: 'not_available', not_available_reason: 'identity_mismatch' },
    ]);

    const rows = Array.from(element().querySelectorAll('[data-testid="issued-request"]'));
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('Colegio de Toledo');
    expect(rows[1].textContent).toContain('Se guardó el 10/12/2026.');
  });

  it('GET /journey with a closed journey goes to the expired session', () => {
    getJourney.mockReturnValue(throwError(() => new ApiProblemError('journey_closed', 410, 'closed')));
    fixture = TestBed.createComponent(AlreadyIssuedComponent);
    fixture.detectChanges();

    expect(toSessionExpired).toHaveBeenCalled();
  });

  it('has no accessibility violations', async () => {
    create();

    expect(await axe(element())).toHaveNoViolations();
  });
});
