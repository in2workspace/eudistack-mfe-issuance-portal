import { PortalConfigSupport } from '../api/generated/journey';

/**
 * Si el tenant da un correo de soporte, el único contacto que muestra el
 * portal. El teléfono y el horario se pueden configurar, pero no se muestran.
 */
export function hasSupportEmail(
  support: PortalConfigSupport | null | undefined,
): support is PortalConfigSupport & { email: string } {
  return Boolean(support?.email);
}
