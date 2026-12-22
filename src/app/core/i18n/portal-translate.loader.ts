import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslateLoader, TranslationObject } from '@ngx-translate/core';
import { Observable, catchError, map, of } from 'rxjs';
import { PortalConfigService } from '../config/portal-config.service';
import { I18N_VERSION } from './generated/i18n-version';

function isObject(value: unknown): value is TranslationObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Mezcla `override` sobre `base`, entrando en los objetos anidados. */
function deepMerge(base: TranslationObject, override: TranslationObject): TranslationObject {
  const merged: TranslationObject = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const current = merged[key];
    merged[key] = isObject(current) && isObject(value) ? deepMerge(current, value) : value;
  }
  return merged;
}

/**
 * Textos del portal (design.md AD-4): los del producto de
 * `assets/i18n/{versión}/{idioma}.json` y, encima, los del tenant de
 * `texts[idioma]` en `GET /config`, que ganan. Si el producto no tiene fichero
 * para un idioma del tenant, quedan los textos del tenant y el castellano de
 * respaldo.
 *
 * La versión es una huella del contenido de los textos, calculada al compilar
 * (`scripts/generate-i18n.mjs`): unos textos nuevos tienen una dirección nueva,
 * así que el navegador no reutiliza los de un despliegue anterior (EUD-408).
 */
@Injectable({ providedIn: 'root' })
export class PortalTranslateLoader implements TranslateLoader {
  private readonly http = inject(HttpClient);
  private readonly config = inject(PortalConfigService);

  getTranslation(lang: string): Observable<TranslationObject> {
    return this.http.get<TranslationObject>(`assets/i18n/${I18N_VERSION}/${lang}.json`).pipe(
      catchError(() => of({} as TranslationObject)),
      map((product) => {
        const tenantTexts = this.config.config()?.texts?.[lang];
        return isObject(tenantTexts) ? deepMerge(product, tenantTexts) : product;
      }),
    );
  }
}
