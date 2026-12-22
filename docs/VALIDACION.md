# Validación de UMBRA

## Avisos con sonido y comunicados — 22/12/2026

- Pasaron 48 pruebas unitarias, las invariantes PostgreSQL completas y 22 pruebas de navegador locales; se mantiene omitido el escenario antiguo opcional que crea datos de producción.
- Audio: activación por gesto del navegador, preferencia individual persistente, identificación de mensajes y pedidos nuevos, silencio para mensajes propios y cambios de estado, deduplicación, agrupación de ráfagas y cancelación de avisos en espera al desactivar.
- Comunicados: permisos de administrador y operador, rechazo de clientes/anónimos/cuentas deshabilitadas, destinatarios activos, transacción completa, recibos privados y reutilización idempotente de solicitudes. Reintentar con contenido distinto se rechaza. La interfaz comprueba selección individual/todas, vista previa, texto escapado, recuperación de un fallo sin duplicados y uso en celular.
- Supabase y Chrome reales, con un administrador y dos bandas temporales: dos llamadas simultáneas producen un único comunicado con dos copias; cada cliente consulta solo su copia y no puede leer recibos globales. La interfaz envía exclusivamente a los dos destinatarios de prueba. Los comunicados se muestran identificados en el portal del cliente, sin controles de trabajador.
- Web Audio real: osciladores ejecutados con AudioContext en estado running tras pulsar Probar sonido; un tono para mensaje, dos para pedido, ningún tono por mensajes propios/cambios de estado ni estando desactivado. La preferencia se conserva después de recargar. La reproducción audible depende del volumen y permisos locales; no se alteró el volumen del sistema.
- Respaldo previo del commit `729654c`: código y tablas/funciones propias, con 93 pedidos y 440 detalles. Los archivos de respaldo y de cuentas temporales se excluyen de GitHub. Dependencias actualizadas con parches compatibles; auditoría npm sin vulnerabilidades conocidas.

## Acciones rápidas del pedido — 22/12/2026

- Pasaron 42 pruebas unitarias, las invariantes PostgreSQL y 19 pruebas de navegador; el escenario antiguo de creación completa continúa opcional y omitido por defecto.
- Nuevas comprobaciones: administradores y operadores habilitados pueden confirmar y entregar; clientes, anónimos y trabajadores deshabilitados no pueden hacerlo. El servidor rechaza saltos de estado, retrocesos, anulados y versiones antiguas.
- Confirmación y entrega conservan los registros de detalles, recetas, importes, porcentajes, fechas originales y notas; no consumen cupo nuevamente ni duplican facturación o tarjetas. Se verificó incluso después de modificar precios y lavado en el escenario local aislado.
- Chrome: confirmación dentro de la tarjeta, cancelación antes de ejecutar, bloqueo del doble clic, recuperación de un conflicto sin reintento automático, entrega en celular y ausencia de controles de gestión para clientes.
- Supabase real con cuentas temporales: dos confirmaciones simultáneas aceptan solo una; se comprueba versión nueva y se rechaza al cliente. Chrome con backend real confirma y entrega desde el flotante sin navegar, y el cliente ve los dos cambios por Realtime.

## Chat flotante y seguimiento de pedidos — 22/12/2026

- 42 pruebas unitarias, las invariantes PostgreSQL y 17 pruebas de navegador locales pasaron. El escenario antiguo de creación completa se mantiene opcional y omitido de forma predeterminada.
- Pruebas nuevas de base: una tarjeta por pedido incluso con reintentos; importe final con lavado; confirmación, entrega y anulación sobre el mismo mensaje; no leídos por cambios del equipo; orden por actividad; restricciones de organización y reasignación sin exponer el pedido al cliente anterior.
- Pruebas nuevas de navegador: flotante en distintas secciones, búsqueda y orden de conversaciones activas, borrador al navegar/reabrir, enlace al pedido exacto, detalle propio sin controles de trabajador, estados y vista móvil.
- Supabase real con cuentas temporales: dos envíos simultáneos de la misma solicitud producen un único pedido y tarjeta; INSERT/UPDATE llegan por Realtime al cliente correcto; confirmación queda no leída para el cliente aunque haya creado el pedido; entrega y anulación conservan una tarjeta. Las ventas creadas por trabajadores también generan su aviso.
- Chrome con Supabase real: abrir conversación desde otra sección, seguir **Ir al pedido**, gestionar su estado y observar la actualización del progreso en el navegador del cliente. El respaldo previo contiene el commit `4dd9bad` y las tablas, funciones y políticas anteriores al cambio. Los datos y credenciales de las pruebas se mantienen fuera del repositorio.

## Portal de clientes — 22/12/2026

- Respaldo previo del commit `63c3d94`, código, historial Git, tablas y auditoría. Restauración local verificada: 88 pedidos, 419 detalles, 11 perfiles y 990 auditorías. La ampliación conserva siete fotografías privadas con tamaño y SHA-256 verificados; no contiene contraseñas de Auth ni secretos SMTP.
- 42 pruebas unitarias y las invariantes PostgreSQL completas pasaron. Las pruebas nuevas cubren alta mediante autorización privada de un solo uso, permisos de la función de servidor, aislamiento entre organizaciones, omisión de notas internas, idempotencia, reservas de cupo, chat, lecturas y bloqueo de cuentas deshabilitadas.
- 15 pruebas de navegador locales pasaron, incluida gestión de accesos por administrador, ingreso de clientes, pedidos, historial propio, chat de operadores y diseño móvil. El escenario antiguo de creación completa de datos se omite de forma predeterminada.
- Integración contra Supabase real con un administrador y dos organizaciones temporales: creación y acceso por usuario, consulta exclusiva de historial propio, precios/materiales calculados en servidor, rechazo de modificaciones del cliente, solicitudes simultáneas de equipo/cliente sin sobrepasar el cupo, mensajes Realtime aislados, lecturas y bloqueo inmediato de una sesión deshabilitada. Cambio de usuario y contraseña conserva la organización y el historial.
- Chrome con backend real: ingreso de cliente y equipo, pedido pendiente, historial anterior del equipo, comprobante PNG, intercambio de mensajes en ambas direcciones, recarga conservando sesión y vista móvil de 390×844 con tres columnas y sin desbordamiento horizontal. Se corrigió un conflicto al compartir nombres de suscripción entre la bandeja y la vista de chats; se verificó con conexiones Realtime reales.
- Las migraciones son aditivas y no modifican precios ni pedidos preexistentes. El portal no crea accesos para organizaciones reales automáticamente. El chat admite texto; las credenciales se entregan por el administrador, sin envío automático.

Los apartados siguientes registran verificaciones de versiones anteriores y sus respectivas fechas.

Fecha: 27/10/2026. Regla vigente confirmada por el usuario: UMBRA tiene disponibilidad ilimitada; el stock es el cupo semanal de cada banda.

## Pseudónimos y acceso

- El primer ingreso requiere elegir un pseudónimo de 3 a 24 caracteres, guardado en el perfil y normalizado a mayúsculas. La base impide nombres duplicados y valida el formato. Cada persona puede modificar únicamente su propio nombre mediante una función protegida; los roles, el correo y la autorización permanecen protegidos.
- El nombre aparece en el menú, las iniciales y la administración de usuarios. Puede editarse desde el perfil del menú lateral. Los miembros existentes eligen su nombre en su próximo acceso a la versión nueva; no se asignaron nombres inventados.
- Acceso, recuperación y elección de nombre comparten una tarjeta alineada. Se verificaron el centrado y los anchos del formulario en 1920×1080, y la visualización en 390×844.
- Pasaron 25 pruebas unitarias, las invariantes PostgreSQL y siete pruebas locales de navegador. La prueba nueva cubre nombre obligatorio, rechazo de duplicados, persistencia al recargar y edición posterior. Las validaciones de pseudónimos también pasaron en Supabase dentro de una transacción finalizada con ROLLBACK, sin cuentas de prueba persistentes.

## Carga de fotografías

- Las siete fotos operativas ya estaban optimizadas a WebP y sumaban unos 18 KB. Cada montaje del componente solicitaba un enlace firmado por foto, cambiando la URL de caché. La prueba local reprodujo 14 peticiones individuales durante el montaje con React StrictMode.
- Se agrupan las firmas en una solicitud, se deduplican pedidos simultáneos y se reutilizan los enlaces durante 55 minutos. La caché de la pestaña sobrevive a recargas, pertenece al usuario actual y se elimina al cerrar sesión. Los enlaces se renuevan antes de vencer; una foto reemplazada tiene una ruta nueva.
- Regresión verificada: siete fotos usan una solicitud inicial y ninguna firma adicional al ir a Productos, volver a Nueva venta y recargar. Las direcciones se mantienen iguales para aprovechar la caché del navegador. No se midió una reducción exacta en segundos sobre la conexión del titular.
- Pasaron 25 pruebas unitarias y seis pruebas locales de navegador. Se cubren expiración, fallos recuperables, almacenamiento bloqueado, aislamiento de usuarios y descarte de respuestas de sesiones anteriores. La prueba que crea datos reales no se ejecutó en esta revisión.

## Revisión visual y de cupos

- Logo original del titular incorporado, conservando transparencia y proporciones, en acceso, recuperación, barra lateral, cabecera móvil, comprobantes y sus PNG, favicon y acceso directo móvil. Cinco pruebas de navegador locales pasaron; incluyen carga real de la imagen, ruta del favicon y exportación PNG con logo.

- Interfaz en escala de grises, marca UMBRA sin subtítulos de RP y una sola sección Stock semanal. El enlace antiguo de inventario redirige a esa sección.
- Ítems compactos con imagen cuadrada de 64 px en escritorio y 52 px en celular, precio unitario y controles de cantidad. Tres columnas en celular de 390 px, sin desbordamiento horizontal.
- Los botones + de todos los productos de una categoría se bloquean al alcanzar el cupo. Las cantidades escritas se ajustan al máximo permitido; quitar unidades libera capacidad inmediatamente. Los combos que no entran completos quedan deshabilitados. Cambiar de organización o duplicar un pedido ajusta el carrito al cupo disponible.
- 18 pruebas unitarias y las invariantes PostgreSQL pasaron. Cuatro pruebas de navegador locales pasaron, incluidas las dos nuevas pruebas de catálogo y navegación responsive con datos aislados. El caso que crea datos reales en Supabase se omite en esta revisión; la prueba completa anterior continúa documentada abajo.

## Verificado

- 12 pruebas unitarias: precios blancos/negros, lavado una sola vez, redondeo entero, ventanas semanales argentinas, tickets y reportes.
- Migraciones completas y pruebas de integración en PostgreSQL mediante PGlite; las mismas invariantes ejecutadas en Supabase con ROLLBACK.
- Importación de diez ventas blancas por $1.134.000, idempotencia, tres contactos sin respuesta, fecha sin hora inventada y asociación al período original.
- Cupos compartidos entre productos, acumulados por organización, excepciones, bloqueo de excesos, edición sin duplicación, precios históricos y anulación.
- Corrección histórica exclusiva de administrador, conservando fecha, precios y auditoría.
- Creación de productos y ventas sin cargar existencias físicas. Entregar no descuenta dos veces el cupo.
- Dos peticiones simultáneas para el último cupo de una categoría: una aceptada y una bloqueada. Dos bandas diferentes pueden comprar simultáneamente con cero existencias físicas.
- RLS: administrador, operador, acceso anónimo y revocación inmediata. Fotografías en bucket privado.
- Navegador Chrome real: acceso, organización/contacto, categoría, productos dinámicos, subida y vista de foto, venta negra, copiar ticket, PNG, edición conservando precio, entrega, límites, CSV, Excel y anulación liberando cupo.
- Escritorio 1440×1000 y celular 390×844; sin desbordamiento horizontal y actualización de rutas internas.
- Compilación TypeScript/Vite. Dependencias fijadas; auditoría npm sin vulnerabilidades conocidas al instalar.

## Publicación

GitHub Actions completó pruebas, compilación y despliegue: https://github.com/reencabj/umbra/actions/runs/40470997437.

URL verificada: https://reencabj.github.io/umbra/. Los tres casos de navegador pasaron contra esa URL, incluido el flujo completo con Supabase real. Se verificaron la firma del PNG, la venta y el importe $52.500 dentro del CSV y del Excel, además de la hoja de detalle de productos.

Limpieza completada y consultada en la base: cero cuentas temporales, cero fotos de prueba, cero pedidos y cero organizaciones de prueba. Permanecen siete productos, cinco categorías y un correo administrador autorizado. La contraseña temporal fue retirada; ninguna credencial de prueba se publicó en el repositorio.

## Alcance y pasos del titular

- El administrador del titular ya está registrado y su correo confirmado. Cada operador debe ser autorizado desde Configuración y activar su propia cuenta.
- Gmail SMTP configurado con puerto 465, nombre remitente UMBRA y contraseña de aplicación generada personalmente por el titular. Se verificó el envío de recuperación de Supabase y su llegada a la bandeja de entrada el 27/10/2026 a las 05:21 de Argentina. La contraseña de aplicación se guardó únicamente en Supabase; no está en GitHub ni en los archivos entregados. La prueba no cambió la contraseña de acceso del usuario.
- Crear organizaciones y revisar precios/cupos; no se necesita stock inicial de UMBRA.
- La importación histórica es opcional y no se ejecuta sobre los datos operativos durante las pruebas.
- El asesor de seguridad de Supabase señala que la protección adicional contra contraseñas filtradas está desactivada. Supabase la ofrece desde el plan Pro: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection. Se exige contraseña de al menos 12 caracteres y correo confirmado. No se contrató un plan pago.
- Las tablas antiguas de existencias físicas se conservan por compatibilidad y auditoría, pero no limitan nuevas ventas ni se ofrecen en la operación actual.
