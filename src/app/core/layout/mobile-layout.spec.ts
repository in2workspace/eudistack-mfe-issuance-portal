import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MobileLayout, OPEN_WALLET, TOUCH_QUERY, deviceKind } from './mobile-layout';

describe('deviceKind', () => {
  it.each([
    [false, { width: 390, height: 844 }, 'computer'],
    [false, undefined, 'computer'],
    [true, { width: 390, height: 844 }, 'phone'],
    [true, { width: 844, height: 390 }, 'phone'],
    [true, { width: 820, height: 1180 }, 'tablet'],
    [true, { width: 1180, height: 820 }, 'tablet'],
    [true, undefined, 'tablet'],
  ] as const)('touch %s, screen %j: %s', (touch, screen, kind) => {
    expect(deviceKind(touch, screen)).toBe(kind);
  });
});

describe('MobileLayout', () => {
  let listeners: ((event: MediaQueryListEvent) => void)[];
  let matchMedia: jest.Mock;

  function withDevice(touch: boolean, screen = { width: 390, height: 844 }): void {
    listeners = [];
    matchMedia = jest.fn(() => ({
      matches: touch,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.push(listener),
      removeEventListener: jest.fn(),
    }));
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: { defaultView: { matchMedia, screen } } }],
    });
  }

  it('AC-13: a touch screen with a short side under 600 px is a phone, from the pointer, not the user agent', () => {
    withDevice(true);

    const layout = TestBed.inject(MobileLayout);

    expect(layout.device()).toBe('phone');
    expect(layout.mobile()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(TOUCH_QUERY);
  });

  it('a phone turned sideways is still a phone', () => {
    withDevice(true, { width: 844, height: 390 });

    expect(TestBed.inject(MobileLayout).mobile()).toBe(true);
  });

  it('a tablet is not a phone', () => {
    withDevice(true, { width: 820, height: 1180 });

    const layout = TestBed.inject(MobileLayout);

    expect(layout.device()).toBe('tablet');
    expect(layout.mobile()).toBe(false);
  });

  it('EC-08: a mouse is a computer, also in a narrow window', () => {
    withDevice(false);

    const layout = TestBed.inject(MobileLayout);

    expect(layout.device()).toBe('computer');
    expect(layout.mobile()).toBe(false);
  });

  it('follows the changes of the pointer', () => {
    withDevice(false);
    const layout = TestBed.inject(MobileLayout);

    listeners.forEach((listener) => listener({ matches: true } as MediaQueryListEvent));

    expect(layout.device()).toBe('phone');
  });

  it('without matchMedia, is a computer', () => {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: {} } }] });

    expect(TestBed.inject(MobileLayout).mobile()).toBe(false);
  });
});

describe('OPEN_WALLET', () => {
  it('AC-14: opens the wallet in a new tab, without opener or referrer', () => {
    const open = jest.fn();
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: { open } } }] });

    TestBed.inject(OPEN_WALLET)('https://wallet.example/t/abc');

    expect(open).toHaveBeenCalledWith('https://wallet.example/t/abc', '_blank', 'noopener,noreferrer');
  });

  it.each(['javascript:alert(1)', 'http://wallet.example/t/abc', 'data:text/html,hi', 'not a url'])(
    'B1: never opens %s',
    (url) => {
      const open = jest.fn();
      TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: { open } } }] });

      TestBed.inject(OPEN_WALLET)(url);

      expect(open).not.toHaveBeenCalled();
    },
  );
});
