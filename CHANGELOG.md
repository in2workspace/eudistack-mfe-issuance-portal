# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Changed (hotfix/cgcom-ux-improvements, pending client approval)

- **The QR knows when it was opened and renews itself only if it was not**: while nobody opened it, 15 seconds before it expires the page asks for a new one with `only_if_unopened`; the QR and its countdown change in place (no loading screen, no focus change) and the line under the QR says "Este código se renueva solo." On `offer_not_renewed` or any failure it does nothing, and the expired state with its button stays. It stops after 6 renewals in a row (about 30 minutes). When the service says the address was opened (`GET .../saved` now answers `opened`), the QR or the choice of device gives way to "Sigue en tu móvil" (or "Sigue en tu cartera" if it was opened with "En este ordenador"): "Ya lo he guardado" stays, the page goes on by itself when it is saved, and "Algo ha fallado: empezar con otro código" asks "¿Empezar con otro código?" before creating another one. "En este ordenador" pressed again after it was opened asks the same question; before, it renewed at once. The contract `api/journey.openapi.yaml` gets `only_if_unopened`, `opened` and the 409 `offer_not_renewed`.
- **Texts for any credential name**: the sentences that take the credential name no longer agree with it in gender ("La llave de acceso que crees allí protegerá tu {{name}}", "Obtén tu {{type}} en cada una"), so they work for every tenant.

- **Where to keep it (UX review CGCOM, desktop only)**: before the QR, step 3 asks "¿Dónde quieres tener tu {{name}}?" with two equal cards, "En mi móvil" (shows the QR) and "En este ordenador" (opens the wallet here at once). The choice replaces the personal-computer notice and the link "¿Prefieres guardarlo en este ordenador?"; the QR view gets "Elegir otro dispositivo". The check that the wallet saved it runs on every view. The phone layout does not change.

- **Plain language for the doctor's journey (language review, 14/12/2026)**: the Spanish and English texts follow the approved glossary. "Cartera digital" first, "cartera" after; "atestación" and "credencial" become the type name the service gives ("DoctorID" in CGCOM) or, with no name, "acreditación" (English: "credential"); "código QR" for the code that is scanned and "código de 6 cifras" for the email code; "comprobar", "crear" and "pedir" replace "verificar", "generar" and "emitir". The notice of a shared computer is now correct: it is safe with your own user, the risk is a shared user ("¿Guardar tu {{name}} en este ordenador?", "Usar mi móvil" · "Sí, es mi usuario"). The loading text, the QR alt text and the computer link take the type name through `{{name}}`. Texts that name "tu colegio" and "tu centro" live in the CGCOM tenant configuration, not here. The test of Spanish texts no longer forbids "móvil" (the approved texts use it).

- **Leaving the portal (UX review CGCOM, point 2)**: every control that ends the journey asks first, with one notice: "¿Salir del portal?" / "Tu solicitud sigue disponible. Para continuar, tendrás que volver a identificarte con tu certificado." / "Seguir aquí" · "Sí, salir" (withdrawing the journey keeps the request). It covers the X of Correo and Datos, "Salir" (was "Volver al inicio") when no more codes can be sent, "Salir" of the data-dispute notice and "Salir" of Final when requests are still pending. The QR step gets the X with the same notice (`JourneyExitService`); it had no way out. Comprobación loses its back arrow, which went to Inicio leaving the session open. Ayuda asks before discarding what was written.

- **Single-use wallet address (UX review CGCOM, point 3)**: the portal remembers, in `sessionStorage`, the wallet addresses already opened from this browser. Opening one again ("¿Tu cartera está en este dispositivo? Ábrela aquí", or "Abrir en mi cartera" on a phone) first asks for a new offer (`POST /journey/offers`) and opens the new address; the QR shows it too. On a computer the tab is opened inside the click and gets the address afterwards, so the browser does not block it.
- **Texts and help (UX review CGCOM, point 4)**: Inicio adds to "Ten a mano" access to the email and the fingerprint, face or PIN of the device, says about 7 minutes, and no longer promises to present the attestation "desde el dispositivo que prefieras". Datos says where the data come from and that they cannot be changed here, shows "No consta" for an empty field, and the button names what it does ("Son correctos, crear mi {{type}}"). Final adds "Qué pasa ahora": saved, the organisation reviews the data and lets the holder know, then they can sign in. Correo, Datos and QR show the tenant's support contact at their foot (`StepHelpComponent`).
- **The QR moves on by itself (UX review CGCOM, point 7)**: while the code is shown the QR asks the service every 4 seconds whether the wallet saved the attestation (`GET /journey/requests/{request_id}/saved`, added to `api/journey.openapi.yaml`) and goes on as "Ya lo he guardado" does when it did. The button stays, with the line "Cuando tu cartera lo guarde, seguiremos solos. Si no avanza, pulsa «Ya lo he guardado»."

## [0.5.0] - 2026-11-27

### Changed

- **EUD-375**: Correo, en el estado del código, no comprueba un código que ya no sirve. Con el código agotado (`too_many_attempts`), caducado (`expired_code` o la cuenta atrás local de `code_expires_at`, sin llamar al servicio) o con el 429 `too_many_requests` de la comprobación, las casillas se vacían y quedan desactivadas, con el mensaje en `aria-live` y el foco en Reenviar si está activo. El 429 muestra su propia cuenta atrás de `Retry-After`, independiente de la de Reenviar; al acabar, o con un código nuevo, las casillas se reactivan si el código sigue vigente y el foco va a la primera. Contrato `api/journey.openapi.yaml` (Recorrido 5): se añade el 429 de `checkEmailCode` con `Retry-After`.

## [0.4.1] - 2026-11-25

### Added

- **EUD-359 — varias solicitudes por sesión, datos no correctos y «Ya lo he guardado»**:
  - Contratos del servicio al día: Recorrido 5 y Fuente auténtica 2.
  - Comprobación saluda al titular por su nombre, con «¿No eres…?» para volver a entrar. Pantallas Sin solicitudes y Tus datos no coinciden (una solicitud con los datos que difieren, o varias con su problema y qué hacer).
  - Correo antes de las solicitudes, una sola vez por sesión, en `/email`, rellenado con el correo conocido.
  - Lista de solicitudes (`/requests`) con organización, identificador, quién la pidió y cuándo, estado en palabras y «Obtener»; «Terminar» lleva a Final.
  - La solicitud actual va en la ruta (`/requests/:requestId/data` y `/offer`) y la guarda de paso la comprueba; al recargar o al volver del Verifier se vuelve a la misma solicitud.
  - Datos por solicitud con «Mis datos no son correctos», que avisa al servicio y explica qué hacer.
  - QR por solicitud con «Ya lo he guardado» como acción principal: declara la atestación guardada y sigue a las solicitudes o a Final; si falla, avisa y deja reintentar. En el ordenador, abrir la cartera es un enlace discreto con el aviso de ordenador personal; en el teléfono, «Abrir en mi cartera» va primero.
  - Una oferta que ya no se puede renovar (409 `request_saved`) deja la solicitud como guardada y el recorrido sigue.
  - Pantalla Final (`/done`) con las guardadas, las que tienen un problema y las pendientes.
  - Prueba que impide «wallet» y «móvil» en los textos en castellano.
  - «Paso X de 3» en Correo, Datos y QR, con la flecha de volver (Correo con el código enviado y Datos con varias solicitudes) y Cancelar como una X en la misma fila.
  - Correo: «Enviando…» con un indicador mientras se envía el código, el aviso de que puede tardar un minuto o estar en «Correo no deseado», y «Será también el correo de tu cartera» junto al subtítulo.
  - Solicitudes y QR con el nombre de la atestación: «Tienes N solicitudes de DoctorID» y «Guarda tu DoctorID en tu cartera» con los tres pasos. «Guardada en tu cartera» en verde.

- **EUD-314 — inicio de sesión con el Verifier**:
  - Cliente OIDC público del Verifier del tenant con `angular-auth-oidc-client` 19: `client_id` `issuance-portal-<tenant>`, PKCE S256, `claims` con el `acr` del nivel del tenant como esencial y scope `openid profile email personal_administrative_number`.
  - Empezar y «Volver a intentarlo» llevan al Verifier con `prompt=login`, para que no reutilice su sesión SSO y quien llega tenga que identificarse. La ruta `callback` canjea el código, abre el recorrido con `POST /journey` y sigue a su paso. Un error de la vuelta (o un `state` o `nonce` que no cuadran) lleva a la identificación no completada; un 503 `config_unavailable`, al error de configuración.
  - Cada llamada al servicio lleva el Access Token, salvo `GET /config` y `POST /incidents`. Con el token caducado o un 401, se renueva con el Refresh Token y se repite la llamada; si no se puede, vuelve al Verifier y retoma el paso, como mucho una vez en 60 s (si el 401 sigue, muestra la identificación no completada). `GET /config` es pública: ni lleva el token ni dispara la renovación.
  - Al recargar, login sin interacción (`prompt=none`); con `login_required` o `interaction_required`, login normal.
  - Tokens, ID Token y nombre del titular solo en memoria. El verificador PKCE, el `state` y el `nonce` van a `sessionStorage` solo mientras el titular está en el Verifier.
  - El nombre del ID Token (`given_name`) queda en memoria para el saludo de Comprobación.
  - Nivel de garantía del tenant: `assurance_level` de `GET /config` (`high` o `substantial`; alto si no viene o aún no hay configuración) decide el `acr` esencial de cada `authorize`, también el de `prompt=none`. Un valor desconocido hace la configuración no válida.
  - Scope de la atestación de login: si `GET /config` trae `login_attestation_scope` (por ejemplo `doctorid`), se añade al `scope` de cada `authorize`, también al de `prompt=none`, para que el Verifier ofrezca la cartera además del certificado. Un valor que no sea un único scope OAuth hace la configuración no válida.

- **EUD-358 — paso Verificar correo**:
  - Ruta `verify-email` entre Datos y QR. Muestra el correo, un componente propio de 6 casillas (admite pegar el código, el autocompletado del sistema y el teclado), Reenviar con la cuenta atrás, Cambiar el correo y Cancelar.
  - El código correcto lleva a QR. Los mensajes del código se anuncian en `aria-live`.
  - Sin más códigos en el recorrido, Volver al inicio retira el recorrido y descarta los tokens.
  - Datos: si el titular cambia un correo ya verificado (o distinto del que tiene el código pendiente) y el servicio responde `resend_too_soon` o `too_many_codes`, se queda en Datos y no pasa a QR con el correo anterior. Con `resend_too_soon` muestra la espera de `Retry-After` y Continuar queda desactivado hasta que acabe; con `too_many_codes` dice que no se pueden enviar más códigos y ofrece Volver al inicio. Solo va a Verificar correo si hay un código pendiente para ese mismo correo.

- **EUD-286 — Comprobación, Datos y QR conectados con el servicio del portal**:
  - Comprobación (`entitlement`), con la guarda de pasos y botón de volver a Inicio: indicador de espera mientras `POST /entitlement` comprueba el derecho; `confirmed` pasa a Datos, `not_confirmed` al caso sin derecho y 503 `authentic_source_unavailable`, un fallo de red o un error sin Problem al caso de fuente no disponible, cuyo reintento repite la comprobación. Sale sin dejar Comprobación en el historial.
  - Los avisos de espera de Comprobación, Datos y QR y el de código caducado se anuncian como estado (`<output>`). En Comprobación, el texto de espera es también el título de la pantalla (`h1`).
  - Datos muestra el nombre y los campos de la atestación tal como los da `GET /journey`, sin etiquetas fijas por tenant, y el correo, siempre visible y rellenado si se conoce. Continuar no se activa sin un correo válido; el correo se guarda solo en memoria y QR pide la confirmación. El correo se valida sin los espacios de los extremos. Cancelar pide confirmación en un aviso; «Sí, cancelar» retira el recorrido, descarta los tokens y vuelve a Inicio, también si la retirada falla.
  - QR muestra la dirección de alta tal cual (`onboarding_url`) con la cuenta atrás hasta `onboarding_expires_at` (solo si es `https` del origen de `wallet_url`) o, si el tenant no usa el alta con ticket, `<wallet_url>/protocol/callback?credential_offer_uri=…` hasta `expires_at`. Sin una dirección que funcione, va al caso de emisión. Al llegar a cero, el QR se atenúa y aparece «Generar un código nuevo» (`POST /journey/offers`). Al recargar, presenta la oferta que tiene el servicio; sin oferta ni correo en memoria, vuelve a Datos.
  - Errores de QR: emisión rechazada o no disponible, red o error sin Problem y alta no preparada van a su caso, y su acción repite la llamada que falló (confirmación o código nuevo) sin volver a identificarse. `offer_not_renewable` va al código no renovable; un correo rechazado (400) vuelve a Datos marcado; `step_not_allowed` vuelve a presentar la oferta vigente o, si no hay y el paso es QR, va al caso de emisión. «Generar un código nuevo» y Continuar hacen una sola llamada por pulsación.
  - En el móvil (menos de 768 px y `pointer: coarse`), «Abrir en mi wallet» va primero y abre el wallet en la misma pestaña. En el ordenador el QR es la acción principal y «¿Prefieres usar el wallet en este ordenador?» (o el botón principal, sin QR) abre el aviso de ordenador personal; el wallet solo se abre con «Continuar en este ordenador». En ese aviso, «Usar el móvil» es el botón principal. El título de QR en el ordenador pide escanear con la cámara del móvil.
  - «He terminado» termina el recorrido, descarta los tokens, olvida el correo y vuelve a Inicio, también si la retirada falla. Salir de QR olvida la dirección con el ticket. Sin derecho o con el código no renovable, los tokens se descartan al mostrar el caso.
  - Pantalla de error: los casos con reintento (identificación no completada, fuente no disponible, emisión fallida y alta no preparada) ofrecen también «Volver al inicio», que retira el recorrido si hay Access Token, descarta los tokens y vuelve a Inicio sin pedir confirmación (prd.md 1.5.0 §3.4, AC-20).
  - Aviso modal accesible (`app-confirm-dialog`): foco inicial en la opción por defecto, foco atrapado, Escape como opción por defecto (también con el foco fuera, tras un clic en el fondo) y foco devuelto a quien lo abrió.

- **EUD-287 — pantalla de error, control de pasos y caducidad de la sesión**:
  - Pantalla de error única (`error/<caso>`) con los ocho casos de prd.md §3.4: configuración no disponible, identificación no completada, derecho no confirmado (con el contacto del soporte de `GET /config`), fuente auténtica no disponible, emisión rechazada, alta en el wallet no preparada, código no renovable y sesión caducada. Cada uno con su título, su texto y su acción principal, sin códigos ni nombres de sistemas. Un caso desconocido va a Inicio. Volver al Verifier y descartar los tokens pasan por `SESSION_ACTIONS`, que rellena EUD-314; hasta entonces van a Inicio y no hacen nada.
  - Guarda de los pasos (`journeyStepGuard`) con `GET /journey` en Datos y QR: el paso lo dice el servicio y, si no corresponde a la ruta, el titular va a la de su paso. Sin Access Token o con 401 va a Inicio; un recorrido terminado o retirado, también; un 410, a sesión caducada. La ruta de Comprobación (`entitlement`) queda lista para EUD-286.
  - 409 `step_not_allowed` y 410 `journey_closed` en cualquier llamada al servicio: el primero lleva a la ruta del paso que indica `GET /journey` y el segundo a sesión caducada. `offer_not_renewable` y los demás los trata la pantalla que llamó.
  - Aviso de caducidad a los 15 minutos sin llamadas al servicio: en Comprobación, Datos o QR, `GET /journey` decide y un 410 muestra la sesión caducada. La comprobación espera un minuto más, para no renovar un recorrido que el servicio está a punto de retirar.
  - Los tokens del titular se descartan siempre que el recorrido acaba (design.md 0.2 §3.1, punto 7): con cualquier 410 `journey_closed` antes de mostrar la sesión caducada, al volver al inicio sin derecho y con el código no renovable. Hasta EUD-314, que provee `SESSION_ACTIONS`, el descarte no hace nada.

- **EUD-284 — Ayuda y Ayuda enviada**:
  - Ayuda envía la incidencia al soporte del tenant con `POST /incidents`: nombre, correo, teléfono opcional, tipo (problema técnico, de acceso, gestión de credenciales u otro), asunto y descripción, con las longitudes del contrato. «Enviar incidencia» no se activa sin los obligatorios (un campo solo con espacios cuenta como vacío), con un correo sin formato válido ni mientras se envía. Si el envío falla (400, 429, 503 o red), un aviso sobre el formulario y lo escrito se conserva. El panel de soporte y el aviso del plazo vienen de `GET /config`, y cada dato que falta no se muestra.
  - Ayuda enviada (`incidents/sent`), sin botón de volver, con el plazo de respuesta que devuelve el servicio, que se guarda solo en memoria. Solo se llega justo después de enviar: un enlace directo, una recarga o el historial llevan a Inicio.

### Changed

- **EUD-359**: los textos en castellano dicen «cartera» y «el dispositivo donde tienes o quieres tener tu cartera», nunca «wallet» ni «móvil». Inicio añade cuánto tarda y qué tener a mano. Datos ya no pide el correo; «Son correctos, continuar» ocupa todo el ancho y «Mis datos no son correctos» es un enlace centrado debajo. Final agrupa lo pendiente y sus acciones en un bloque centrado. En el ordenador, la cartera se abre en una pestaña nueva (`noopener`, `noreferrer`), para que el portal siga abierto.

- **EUD-314**: `SESSION_ACTIONS` ya inicia el login y descarta los tokens de verdad en todos los finales del recorrido. La guarda de pasos ya no manda a Inicio sin token o con un 401.
- **EUD-314**: la guarda de parámetros conserva `code` y `state` en la ruta `callback`; en las demás sigue borrando `u`, `code` e `identified`.
- **EUD-314**: el build de producción no incrusta el CSS crítico (`inlineCritical: false`): su `onload` en línea lo bloquea la política de seguridad de contenido.

- **EUD-358**: Continuar en Datos envía el código al correo con el idioma de la interfaz (`Accept-Language`) y va a Verificar correo. Si el correo del campo es el que ya está verificado (comparado sin los espacios de los extremos), Continuar va directamente a QR sin enviar ningún código. Los fallos del envío se muestran en Datos: correo no válido, envío no disponible y demasiados envíos con cuenta atrás.
- **EUD-358**: QR confirma sin cuerpo y solo con el correo verificado. El correo ya no se guarda en memoria para la confirmación.
- **EUD-358**: la guarda y el navegador del recorrido eligen entre Datos, Verificar correo y QR según `email_verification`. El interceptor guarda `Retry-After` en el error.
- **EUD-358**: contrato `api/journey.openapi.yaml` actualizado con la verificación del correo.

- **EUD-286 — recorrido `completed` en QR**: el servicio pasa el recorrido a `completed` con la primera oferta. La guarda y la ruta del paso lo llevan a QR, no a Inicio, para que el código nuevo, los reintentos de la pantalla de error y el 409 `step_not_allowed` sigan en QR. Una sesión caducada olvida también el correo escrito en Datos. Abrir el wallet en el ordenador solo admite direcciones `https`. `npm run api:sync` copia el contrato de Fuente auténtica de `EUD-330-fuente-autentica`.

- **EUD-284 — Inicio con la configuración del tenant**: los enlaces legales y el correo, el teléfono y el horario de soporte vienen de `GET /config`, sin `href="#"` ni valores fijos o deducidos del nombre del tenant; lo que el tenant no define no se muestra. Vuelven «Pedir ayuda» en la cabecera principal y la franja «¿Necesitas ayuda?» con el correo de soporte y «Abrir incidencia», que llevan a Ayuda. «Empezar» llama a `SESSION_ACTIONS.restartLogin()`, que EUD-314 conecta con el Verifier; hasta entonces se queda en Inicio.
- **EUD-284 — incidencias sin Access Token**: `POST /incidents` es público, así que el interceptor de la API no le añade el token aunque el titular se haya identificado, y no reinicia el temporizador de inactividad del recorrido.

- **EUD-287 — configuración no disponible en la pantalla de error**: el caso pasa a `error/config-unavailable`, con la cabecera del tenant y el mismo reintento; el botón queda desactivado mientras reintenta.

### Removed

- **EUD-359**: rutas `user-data`, `verify-email` y `offer`, el botón «He terminado», el error terminal de oferta no renovable, los botones de atrás de la cabecera en Correo y Datos (los sustituye la flecha junto al paso), el botón Cancelar de abajo (ahora una X) y el enlace para copiar la dirección del QR con su componente `credential-offer-url-box` (prd 1.9.0, FR-07).

- **EUD-286**: la ventana fija de 10 minutos de la oferta (`obtainedAt`, `CREDENTIAL_OFFER_PRESENTATION_TTL_MS`), el aviso de no disponible de QR y sus textos `credentialOffer.unavailable.*`, los botones Cancelar y «Marcar como completado» de QR, el `target="_blank"` del enlace al wallet y los `aria-label` que no contenían el texto visible.

- **EUD-284**: el envío simulado de Ayuda, su número de incidencia inventado y los contenidos de la demo que no están en los wireframes (teléfono gratuito, preguntas frecuentes y guía con `href="#"`, texto del número de colegiado), el botón «Contactar por Email» de Inicio y `resolve-support-email.ts`.

- **EUD-287**: la pantalla `config-unavailable` y su ruta `unavailable`, `pendingJourneyGuard` y `cannot-continue-reason.ts`. La pantalla QR conserva su aviso de no disponible, sin motivo y con los textos en `credentialOffer.unavailable.*`, hasta que EUD-286 lo convierta en QR caducado.

### Fixed

- **EUD-374 — pantallas desplazadas al navegar**: cada pantalla nueva se abre arriba, con la cabecera a la vista. Antes se abría a la altura de la anterior, y «Abrir incidencia» mostraba Ayuda sin la cabecera.

- **EUD-374 — volver atrás**: al volver atrás con el navegador desde Ayuda, Inicio recupera la posición en la que estaba.

## [0.4.0] - 2026-10-27

### Removed

- **EUD-283 — demo retirada de la interfaz**: la identidad del titular ya no se lee de la dirección (`?u=`, `?identified=1`) ni de `sessionStorage`, y desaparece el usuario simulado con `?code=`. El portal ya no tiene identificación propia, porque el titular se identifica en el inicio de sesión del Verifier: fuera `identify-methods`, la ruta `/identify`, `features/identification/`, `identificationReturnGuard`, la sesión de arranque en `sessionStorage` e `IssuanceStartService`; "Empezar" queda sin destino hasta EUD-314. Fuera también `DoctorIdOidcService` (canjeaba el ID Token en el navegador sin comprobar la firma), la landing de ACME, `features/issuance-entry-point/`, `IssuanceStateService`, `AuthenticatedUser`, `issuance-return.ts`, `TenantPortalConfigSource`, la petición de la oferta de la demo (`POST /api/bootstrap` con los datos del titular desde el navegador) y código muerto. `env.js` solo conserva el override de tenant: fuera las claves OIDC, de entrada de emisión, de la oferta y de identificación, y sus variables en los tres despliegues; las del repositorio de GitHub se pueden borrar a mano.

### Fixed

- **EUD-164 — carril "Certificado Digital" roto en STG**: el paso `Generate env.js` de `cd-stg`/`cd-pro` no exportaba `IDENTIFICATION_URL`, `IDENTIFICATION_CORRELATION_MODE` ni `IDENTIFICATION_CORRELATION_PARAM` a `envsubst`, así que llegaban vacías al `env.js` desplegado y `IdentificationRedirectService` fallaba cerrado con `IDENTIFICATION_CONFIG_INVALID` ("No se puede continuar en este momento"). Mismo defecto que ya corrigió `d36bb39` para las variables de EUD-163.

### Changed

- **EUD-283 — marca, idioma y configuración**: la marca y los idiomas vienen del `theme.json` del tenant en los recursos compartidos, como en el Login y el Wallet, con el tema de EUDIStack si no carga; `GET /config` aporta lo propio del portal (textos del tenant, soporte, enlaces legales y dirección del wallet). El idioma inicial es el del navegador si el tenant lo ofrece y, si no, su idioma por defecto; los textos del tenant sustituyen a los del producto, que dicen "atestación" en lugar de "credencial". Datos y QR vuelven a Inicio (`pendingJourneyGuard`) hasta EUD-286/EUD-287, y `CredentialOfferService` conserva sus estados y la caducidad sin pedir la oferta. El canal de soporte y "¿Necesitas ayuda?" de Inicio quedan comentados temporalmente (EUD-284). La dirección del wallet de `/config` tiene que ser `https` y cada enlace legal `https` o una ruta del propio host, y la cabecera cabe en 320 px aunque el logo del tenant sea ancho.
- **EUD-301 — `DoctorIdOidcService` adaptado a los campos de DoctorID v1**: lee `personal_administrative_number`, `medical_board` y `medical_speciality` en lugar de `registrationNumber`, `provincialBoard` y `specialty`, y deja de leer `firstName`, `lastName` y `nationalId` del `id_token`.
- **EUD-38 — allowlist de licencias unificada**: `.github/license-policy.json` es ahora la transcripción íntegra de `conv-quality-security-gates.md` §16.1, idéntica en los trece repositorios con gate. Añade `LGPL-2.1-only`, la grafía SPDX vigente del mismo permiso que `LGPL-2.1`, que ya estaba admitido: `logback` 1.5.34 la declara así y el gate la bloqueaba por la grafía, no por la licencia. Incorpora también las cuatro entradas que faltaban en este repositorio respecto de la convención (`EPL-1.0`, `LGPL-2.1`, `GPL-2.0-with-classpath-exception`, `Python-2.0`): una divergencia local de la política no es una decisión del repositorio, es un defecto.

### Added

- **EUD-283 — base común de la interfaz**:
  - Clientes TypeScript generados de los dos contratos del servicio, Recorrido y Fuente auténtica (`api/`, `npm run api:generate` con openapi-generator en Docker antes de cada build y test; `npm run api:sync` los copia de `eudistack-platform-dev`). El generador y Prism se ejecutan desde `node_modules`, nunca con `npx`.
  - Interceptor para `/issuance-portal/api/v1`: errores traducidos a `ApiProblemError` (`type`, `status`, `title`) y `Authorization: Bearer` cuando hay Access Token (`ISSUANCE_PORTAL_ACCESS_TOKEN`, que rellena EUD-314). Sin cookie ni `X-Requested-With`.
  - Cabecera común en todas las pantallas: logo del tenant, nombre del portal, selector con los idiomas del tenant y botón de volver por ruta.
  - Las direcciones de la demo anterior pierden `?u=`, `?code=` e `?identified=` al entrar, para que la identidad no quede en la barra de direcciones ni en el historial.
  - Pantalla "Ahora no se puede continuar" cuando `GET /config` falla, con la cabecera del tenant y "Volver a intentarlo", que va a Inicio cuando ya están los textos del tenant (prd.md 1.4.0 §3.4).
  - Textos de producto en inglés (`assets/i18n/en.json`) y `npm run mock:api` con un mock de la API a partir de los contratos y un token de prueba.

- **EUD-220 — SBOM CycloneDX and License Gate**: Added CycloneDX 1.6 SBOM generation (`npm run sbom`), CI license compliance gate (`license-gate.yml`), and automated SBOM asset attachment to GitHub Releases. The evaluator is vendored at `.github/scripts/license-gate.mjs` with its own `node --test` suite, which the gate workflow runs before evaluating anything: this repository verifies itself without depending on any other one. Free-text upstream license names resolve through a reviewed SPDX equivalence table instead of piling up as expiring exceptions, and the `CODEOWNERS` rules that protect the policy, the exception register and the evaluator sit at the END of the file, because GitHub applies the last matching pattern.

- **EUD-164** — Redirigir a identificación y retomar el flujo, carril "Certificado Digital" (US-03).
  - **Alcance acotado por decisión de PO (2026-08-14):** el gate de correlación de esta Story cubre únicamente el método "Certificado Digital" de la pantalla de selección (`IdentifyMethodsComponent`, ruta `identify`). `doctorId` mantiene su propio mecanismo de correlación ad-hoc (PKCE `state` contra el Verifier), sin unificar; `eDNI`, `claveMobile` y `video` (autenticación dentro de la misma app) quedan fuera de alcance — no hay retorno externo que correlacionar y no sufren ninguna regresión (AC-08).
  - `TenantIdentificationConfig` + `resolveTenantIdentificationConfig()`: destino de identificación y modo de correlación (`echo` | `same_context`) resueltos en runtime por tenant, fail-closed sin default en código (AC-01, ES-01, ES-02).
  - `IdentificationRedirectService` + `ExternalNavigator` (nuevo — EUD-162 lo documentó como seam pero nunca lo implementó): al elegir "Certificado Digital", sella la sesión de arranque con una referencia de correlación de un solo uso (128 bits CSPRNG) y una ventana de validez absoluta de 15 min **antes** de navegar (AC-01, AC-02, NFR-S-164-01, NFR-S-164-02).
  - `validateIdentificationReturn()` + `IdentificationReturnService`: gate único de NFR-S-01 — rechaza retornos no correlacionados, expirados, ya consumidos (uso único, AC-05) o de otro tenant (AC-07, aislamiento por subdominio), sin exponer al titular el motivo técnico exacto (AC-04). Resultado tri-estado (`correlated`/`rejected`/`out_of_scope`) traducido al `correlated: boolean` que EUD-165 ya consume — `out_of_scope` (los métodos fuera de alcance) nunca cierra en `false` (AC-08).
  - `identificationReturnGuard`: segunda capa de defensa en la ruta `user-data`, junto al `authGuard` existente (ES-06).
  - Config runtime nueva y **obligatoria por despliegue** (fail-closed, sin default embebido): `identification_url`, `identification_correlation_mode`, `identification_correlation_param` en `env.js`/`env.template.js` (`environment.ts`/`.prod.ts` en dev/prod) — sin poblarlas, el carril "Certificado Digital" no redirige.
  - `CannotContinueReason`: extensión aditiva con `IDENTIFICATION_CONFIG_INVALID`, `START_SESSION_ABSENT`, `START_SESSION_EXPIRED`, `RETURN_ALREADY_CONSUMED`.
  - Riesgo residual **M** declarado (no bloqueante): en modo `same_context` (mientras el identificador de EUD-20 no eco-e la referencia), un retorno forjado entregado a un titular con arranque en curso sería aceptado — acotado por TTL de 15 min, uso único y comprobación de tenant. El salto a `echo` es solo configuración. Escalado a EUD-20 como requisito de integración.
- **EUD-163** — Presentar la oferta de credencial al titular: QR + deeplink (US-02).
  - `CredentialOfferComponent` (ruta `offer`, protegida por `authGuard`): cuatro estados — `loading` (AC-04), `ready` con QR + enlace visibles a la vez (AC-01, AC-02), `ready-without-qr` cuando la URL supera 1200 caracteres codificados (ES-06), y `unavailable` con aviso genérico + Reintentar, sin causa técnica ni identificador interno (AC-05). QR generado con `qrcode` a partir de un único cálculo (`resolveWalletInvocationUrl`) que también alimenta el enlace. Accesible: alternativa textual del QR, nombre accesible del enlace, cambios de estado anunciados (AC-08, WCAG 2.1 AA).
  - `CredentialOfferService`: orquesta la petición con guard single-flight y memoización por clave de proceso — una oferta ya presentada nunca se solicita ni se sustituye dos veces (AC-07); `retry()` disponible tras un fallo o expiración; temporizador de caducidad de 10 min sin renovación deslizante (NFR-S-163-01).
  - `CredentialOfferSource`: `HttpClient.post` con timeout de 15 s (NFR-P-163-01) y validación de la referencia en la frontera; nunca propaga `status`/`error`/`url` de la respuesta ni los registra (NFR-S-163-03).
  - Config runtime nueva y **obligatoria por despliegue** (fail-closed, sin default embebido): `credential_offer_url` y `credential_offer_link_base` en `env.js`/`env.template.js` (`environment.ts`/`.prod.ts` en dev/prod) — sin poblarlas, la pantalla siempre presenta "oferta no disponible" (ES-02).
  - `CredentialOfferUrlBoxComponent`: literales externalizados a i18n, color CGCOM hardcodeado `#1A5276` sustituido por el token de branding `brand-accent` (EUD-166); comportamiento de copia sin cambios (EC-05).
  - `CannotContinueReason`: extensión aditiva con `OFFER_UNAVAILABLE` y `OFFER_TIMEOUT`.
- **EUD-162** — Pantalla informativa de arranque de emisión con CTA self-service (US-01).
  - `IssuanceInfoComponent`: estado informativo (info + CTA) y estado "no se puede continuar" (aviso genérico + Reintentar), sin fugar detalle interno (AC-01, AC-04, AC-05, AC-06).
  - `IssuanceStartSession` + `IssuanceStartSessionStore`: sesión de arranque del titular persistida en `sessionStorage`, fail-closed si la escritura falla (AC-02, ES-03).
  - `IssuanceStartService`: orquesta el arranque con guard de double-submit (EC-02) y navegación externa (`ExternalNavigator`), seam para EUD-164.
  - `resolveIssuanceStartUrl()`: destino del CTA configurable vía `environment.issuanceStartUrl` (runtime `env.js`), con fallback seguro `'#'` (ES-02).
  - `CannotContinueReason`: enum cerrado con colapso a `Unknown` para causas desconocidas (ES-01), seam para EUD-163/EUD-164.
  - Accesibilidad WCAG 2.1 AA: CTA operable por teclado, `aria-label`, único `h1`, objetivo táctil ≥44×44px (AC-03, EC-01).
  - i18n: `@ngx-translate` con `MissingTranslationHandler` determinista (nunca `undefined`/`null`/vacío) y catálogo `es.json` (AC-04, EC-03).
  - Re-apuntada la ruta de entrada (`''` → `portal`) a `IssuanceInfoComponent`; rutas demo CGCOM existentes quedan intactas hasta EUD-163/EUD-164.
- **Tenant-configured issuance entry point (EUD-165)** — after identification the
  portal selects and starts the entry point (`WITH_VALIDATION` / `DIRECT`)
  configured per tenant via runtime `env.js`, fail-closed when the configuration
  is missing or invalid, with a safe no-op when the downstream target is not yet
  set.
- **EUD-166 US-05 — Branding and language resolved per tenant at runtime**: the portal now resolves tenant identity from the subdomain (`resolveTenantIdentity`, with a `window.env.tenant` override for dev/local), loads the tenant's branding/language descriptor from the shared assets repository (`TenantBrandingSource`, `{assetsBaseUrl}/{tenant}/theme.json`, SAD §8.8), and applies it via a fail-safe resolver (`resolveTenantBranding`) before the component tree bootstraps (`APP_INITIALIZER`, AC-06 — no flash). Logo, theme tokens (CSS custom properties consumed by Tailwind), favicon, app name and language are exposed through `BrandingService`/`TenantLanguageService`. A tenant without branding configured, with a partial/malformed descriptor, or hit by a network failure or timeout always falls back to the neutral `DEFAULT_EUDISTACK_BRANDING` — never to another tenant's branding (AC-01 to AC-06, EC-01 to EC-05, ES-01 to ES-05).
- **EUD-166 — `@ngx-translate` wiring kept on the `provideTranslateService` API**: EUD-162 and EUD-166 independently wired `@ngx-translate` (`TranslateModule.forRoot` vs. `provideTranslateService`); the rebase onto `main` converges on EUD-166's `provideTranslateService` setup (`defaultLanguage: 'es'`, `useDefaultLang: true`, deterministic `AppMissingTranslationHandler`) since it is a strict superset — it additionally drives tenant language resolution (`TenantLanguageService`) from the branding pipeline above.

### Fixed

- **EUD-164 — `IssuanceStartService._isStarting` nunca se liberaba tras un arranque:** como `identify` es una ruta interna de la misma SPA (no recarga el documento), el servicio singleton seguía vivo entre navegaciones — un segundo arranque en la misma carga tras un retorno rechazado era un no-op silencioso, así que AC-06 (reintentar genera un arranque nuevo) solo se cumplía por accidente. `retry()` ahora libera el guard explícitamente; el guard de doble-submit dentro de `start()` (EC-02) queda intacto.

### Removed

- **EUD-163 (AD-5) — Retirada de material demo CGCOM superado por la feature real:** `IssuerService`, `CredentialQrComponent` y la ruta `qr` se eliminan (sin consumidores tras la feature nueva). `IssuanceStateService` pierde las señales `credentialOfferUrl`/`bootstrapLoading`/`bootstrapError` y sus setters (`authenticatedUser` intacto). `UserDataComponent.onContinue()` deja de invocar `IssuerService.bootstrap()` y navega directamente a `/offer`, donde la obtención de la oferta pasa a vivir.

### Changed

- **EUD-162 (post-cierre) — CTA "Empezar" y bootstrap de emisión pasan a rutas same-origin (multi-tenant fix):** bug detectado en dev — con el tenant resuelto en "dome" (`https://dome.127.0.0.1.nip.io:4443/identify/portal`), el CTA redirigía a `https://cgcom.127.0.0.1.nip.io:4443/cert/`, porque `resolveIssuanceStartUrl()`/`landing.component`/`IssuerService` leían hosts absolutos hardcodeados a `cgcom.*` (`environment.certIdentifierUrl`, `environment.bootstrapApiUrl`). nginx enruta `/cert/` y `/identify/api/bootstrap` de forma idéntica bajo cualquier subdominio de tenant (`location ^~ /cert/`, `location ~ ^/identify/(api/|health)` → mismo `cert-server`), así que ambos pasan a rutas relativas same-origin (`/cert/`, `/identify/api/bootstrap`) — sin reconstruir ni leer ningún host, preservando el tenant actual automáticamente. `environment.certIdentifierUrl` / `environment.bootstrapApiUrl` / `environment.issuanceStartUrl` (y sus `cert_identifier_url` / `bootstrap_api_url` / `issuance_start_url` en `env.js`/`env.template.js`) quedan sin consumidores y se retiran. `IssuanceStateService.certIdentifierUrl` eliminado (único consumo). **Fuera de alcance de este fix:** `eudistack-cgcom-cert-identifier-service` (backend `cert-server.mjs`) sigue enviando `X-Tenant: cgcom` hardcodeado al Issuer real y su allow-list CORS solo acepta origin `cgcom.*` — sin ese fix en paralelo (rama `fix/` propia en ese repo), el flujo de identificación seguirá bootstrapeando contra el tenant CGCOM independientemente del subdominio.

- **`doctor-data` renombrado a `user-data` + contenido por tenant:** el nombre de ruta/componente (`portal/doctor-data`, `DoctorDataComponent`) era CGCOM-específico pese a que la pantalla ya no lo es tras este cambio. Renombrado a `portal/user-data`/`UserDataComponent` (`git mv`, actualizadas las 2 navegaciones que apuntaban a la ruta antigua en `app.component.ts` y `credential-qr.component.ts`). El copy de la pantalla (título, etiquetas de campo, aviso informativo) ahora depende del tenant resuelto: CGCOM ve "Datos del Médico" (Número de colegiado, Colegio Provincial, Especialidad); el resto ve "Datos del Empleado" (Número de empleado, Empresa, Puesto). Logo del header pasa a `BrandingService.logoUrl()` (antes `cgcom-header-logo.svg` fijo) y los colores hardcodeados (`#1A5276`/`#E67E22`) a los tokens `brand-primary`/`brand-secondary` ya usados en el resto del repo (EUD-166).

- **EUD-162 (post-cierre):** footer de `IssuanceInfoComponent` alineado con el de `/identify/demo` (columnas "Enlaces Útiles" y "Soporte" + copyright con "Desarrollado por Altia"), sin el logo CGCOM. Añadido botón "Canal de Soporte" en el hero y sección "¿Necesitas Ayuda?" (Reportar Incidencia -> `/portal/incidents`, Contactar por Email -> `mailto:`), reutilizando el email/teléfono ya usados en `incidents.component`. Textos vía i18n (`es.json`). Tests de `issuance-info.component.spec.ts` ajustados para verificar el CTA de arranque por `aria-label` en vez de contar el total de botones de la pantalla (ver nota de alcance en AC-01, `docs/EUD-23-portal-emision/EUD-162/acceptance-criteria.md`).
- Migrado el test runner de Karma/Jasmine (default Angular CLI) a **Jest + jest-preset-angular + jest-axe**, alineando el repo con el resto de la flota Angular EUDIStack.
- **EUD-162 (post-cierre, AD-5):** rediseño del estado informativo de `IssuanceInfoComponent` adoptando el lenguaje visual del Demo CGCOM (`features/portal/landing`) en versión neutra: hero con degradado + icono, secciones "¿Qué es la Cartera de Identidad Digital?" y "Cómo funciona", y footer con enlaces legales (texto plano, sin destino real todavía) + copyright. Añadida la ruta `demo` para mantener accesible el `LandingComponent` preexistente, huérfano tras re-apuntar `portal`. `DeterministicMissingTranslationHandler` extraído a fichero propio y cubierto por test (EC-03).
- **EUD-162 (merge con main / EUD-165):** `IssuanceStartSessionStore` y `CannotContinueReason` se alinean con la versión ya integrada en `main` (consumida por `IssuanceEntryPointService`, EUD-165): `create()` recibe ahora el objeto `IssuanceStartSession` completo (la generación del id se movió a `IssuanceStartService`) y devuelve `boolean` en vez de la sesión o `null`, preservando el fail-closed de ES-03 sin afectar a `read()` (el único método que consume EUD-165).
- **EUD-166 — Test infrastructure migrated from Karma/Jasmine to Jest** (`jest-preset-angular`, same pattern as `eudistack-mfe-login`): `angular.json`'s `test` target now uses `@angular-devkit/build-angular:jest`, and `npm test` runs `jest` directly. Converges with EUD-162's independent migration to the same tooling.

[Unreleased]: https://github.com/in2workspace/eudistack-mfe-issuance-portal/compare/main...HEAD
