import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/** What the holder has in hand. Decides the QR screen layout and the place texts. */
export type DeviceKind = 'phone' | 'tablet' | 'computer';

/** Touch pointer: a phone or a tablet. A mouse or a trackpad is a computer. */
export const TOUCH_QUERY = '(pointer: coarse)';

/**
 * A touch screen whose short side is under this size is a phone. The short
 * side does not change when the phone turns sideways, as the window width does.
 */
export const PHONE_MAX_SHORT_SIDE_PX = 600;

/**
 * Phone, tablet or computer, from the pointer and the screen size, not from
 * the user agent or the window width. A phone turned sideways stays a phone; a
 * narrow window with a mouse stays a computer. An unknown screen size on a
 * touch device counts as a tablet.
 */
export function deviceKind(touch: boolean, screen: { width: number; height: number } | undefined): DeviceKind {
  if (!touch) {
    return 'computer';
  }
  const shortSide = Math.min(screen?.width ?? 0, screen?.height ?? 0);
  return shortSide > 0 && shortSide < PHONE_MAX_SHORT_SIDE_PX ? 'phone' : 'tablet';
}

/** The device of the holder; follows the pointer changes (a tablet with a keyboard). */
@Injectable({ providedIn: 'root' })
export class MobileLayout {
  private readonly _device = signal<DeviceKind>('computer');
  readonly device = this._device.asReadonly();
  /** Phone layout: open the wallet first, on this same phone. */
  readonly mobile = computed(() => this._device() === 'phone');

  constructor() {
    const view = inject(DOCUMENT).defaultView;
    const media = view?.matchMedia?.(TOUCH_QUERY);
    if (!view || !media) {
      return;
    }
    const update = (touch: boolean): void => this._device.set(deviceKind(touch, view.screen));
    update(media.matches);
    const onChange = (event: MediaQueryListEvent): void => update(event.matches);
    media.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => media.removeEventListener('change', onChange));
  }
}

/**
 * Abre el wallet del tenant en una pestaña nueva, para que el portal siga
 * abierto y el titular pueda pulsar «Ya lo he guardado» al volver (decisión
 * de la Tech Lead, 2026-11-18; el wireframe decía la misma pestaña). Solo lo
 * usa el ordenador, tras el aviso de ordenador personal: en el teléfono es un
 * enlace en la misma pestaña (design.md §6: en otra no funciona en el móvil).
 * Sin `opener` ni `Referer` hacia el wallet. Inyectable para poder probarlo.
 * `window.open` no pasa por el saneador de Angular: solo abre direcciones
 * `https:` (review B1).
 */
export const OPEN_WALLET = new InjectionToken<(url: string) => void>('OPEN_WALLET', {
  providedIn: 'root',
  factory: () => {
    const view = inject(DOCUMENT).defaultView;
    return (url: string) => {
      if (isHttps(url)) {
        view?.open(url, '_blank', 'noopener,noreferrer');
      }
    };
  },
});

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
