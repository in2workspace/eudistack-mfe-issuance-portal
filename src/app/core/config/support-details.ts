import { PortalConfigSupport } from '../api/generated/journey';

/**
 * Si el tenant da un correo de soporte, el único contacto que muestra el
 * portal. El teléfono y el horario se pueden configurar, pero no se muestran.
 */
export function hasSupportDetails(support: PortalConfigSupport | null | undefined): support is PortalConfigSupport {
  return Boolean(support?.email);
}
