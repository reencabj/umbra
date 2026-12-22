# Portal de clientes

El acceso del equipo continúa con correo y contraseña. La opción **Organización** permite entrar con el usuario y contraseña compartidos de una banda. Después del acceso, el rol guardado en la base determina la página: equipo administrativo u organización. Una organización nunca carga el conjunto de datos del equipo.

## Crear un acceso

1. Entrar como administrador y abrir **Organizaciones**.
2. En la fila de la banda, pulsar la llave **Acceso del cliente**.
3. Elegir usuario y contraseña de al menos 12 caracteres. Se puede generar y copiar el acceso.
4. Pulsar **Crear acceso** y compartir las credenciales con el responsable.

Desde la misma ventana se puede cambiar el usuario, asignar una nueva contraseña o deshabilitar el acceso. Dejar la contraseña vacía conserva la actual. Los operadores no pueden gestionar cuentas. No se crea ningún acceso real automáticamente.

Supabase Auth gestiona las contraseñas. El usuario se transforma internamente en un identificador de correo reservado bajo `clientes.umbra.invalid`; no se envían correos a esa dirección ni se pide un correo real a las organizaciones. El administrador usa una función de servidor para crear o actualizar la cuenta. Las claves de servicio permanecen exclusivamente en el entorno de esa función.

La creación utiliza una autorización privada de un solo uso, válida durante cinco minutos y ligada al usuario y a la organización. Solo la función de servidor puede emitirla después de comprobar al administrador. Los metadatos editables de Auth no pueden elegir un rol ni una organización. El vínculo existente tampoco se puede reasignar desde el cliente.

## Pedidos

El cliente ve el catálogo activo, el cupo propio, precios blancos, dinero con el lavado configurado y materiales/partes. El envío reserva cupo y crea un pedido **Pendiente**, sin facturar. El servidor deriva la organización de la sesión, fija el estado y calcula precios, materiales y cupos; no acepta esos valores desde el navegador.

El equipo confirma, entrega, corrige o anula desde **Pedidos**, como hasta ahora. El cliente consulta estados y comprobantes, sin editar ni anular. El historial incluye las ventas anteriores de su organización. Las notas internas, contactos, usuarios, auditoría y ventas ajenas no forman parte de la respuesta al cliente.

Las reservas de los clientes comparten el mismo bloqueo transaccional de las ventas del equipo. Se mantienen la idempotencia, los precios históricos y la disponibilidad ilimitada de UMBRA.

## Chat

Cada organización tiene una conversación privada de texto. El cliente la abre desde el botón flotante **Chat con UMBRA**. Administradores y operadores responden desde **Chats**. Los mensajes se guardan, se actualizan mediante Realtime y muestran mensajes no leídos. Si la conexión se interrumpe, la consulta periódica mantiene la conversación actualizada.

El equipo también puede abrir **Chats** desde el botón flotante de cualquier sección. Muestra conversaciones con actividad, ordenadas por su última actualización, y conserva el borrador de cada banda mientras dura la sesión. La flecha permite ampliar la conversación en la sección de Chats.

Cada pedido nuevo crea una única tarjeta **Pedido realizado** dentro de su conversación. El equipo usa **Ir al pedido → Gestionar pedido** para trabajar sobre ese pedido. El cliente usa **Ver pedido** para abrir exclusivamente su comprobante. La barra muestra Pendiente, Confirmado o Entregado; un pedido anulado aparece separado como anulado.

Administradores y operadores pueden usar **Confirmar pedido** cuando está pendiente y **Marcar como entregado** cuando está confirmado. Cada acción se confirma dentro de la tarjeta. No aparecen en pedidos entregados o anulados ni en el portal del cliente. El servidor comprueba el rol habilitado y la versión del pedido; una tarjeta desactualizada se actualiza y requiere revisar la acción, sin reintentar el cambio automáticamente. La operación solo cambia estado, versión y fecha de modificación: conserva los importes, precios, materiales, fecha original y cupo reservado.

Los cambios de estado actualizan la tarjeta original, reordenan la bandeja y vuelven a mostrarla como no leída para los demás participantes. El importe y el estado se obtienen desde el pedido actual mediante una función con permisos, sin exponer notas internas. Si se corrige la organización del pedido, su tarjeta pasa al chat correcto. No se generan tarjetas retroactivas para pedidos anteriores ni importaciones históricas.

Las contraseñas no se almacenan en las tablas del portal. Las políticas de la base y las funciones de servidor restringen cada organización a sus propios pedidos y mensajes. Deshabilitar la cuenta o la organización bloquea inmediatamente nuevas consultas y operaciones aunque exista una sesión anterior.

## Componentes de despliegue

### Avisos y comunicados del equipo

El altavoz de la cabecera permite a cada administrador u operador habilitar sus propios avisos. La preferencia se guarda en su perfil y no modifica la de otras personas. Comienza desactivada. Usar **Probar sonido** si el navegador necesita una interacción para habilitar audio en la sesión. La página debe permanecer abierta; no hay notificaciones push con la página cerrada. Una recarga no reproduce mensajes viejos. Se distinguen mensajes nuevos de clientes y pedidos nuevos; se omiten mensajes propios, comunicados salientes y cambios de estado. Se agrupan ráfagas y se evitan repeticiones entre pestañas del mismo navegador.

Desde **Chats → Enviar comunicado** o el megáfono del flotante se eligen organizaciones activas, todas o algunas, y un texto de hasta 4000 caracteres. La revisión muestra los destinatarios y el contenido exactos antes de confirmar. Se admiten hasta 1000 organizaciones por envío. El comunicado se guarda en cada chat privado con una etiqueta; el cliente nunca ve la lista de destinatarios.

La función `broadcast_message` exige pertenencia habilitada al equipo y valida todos los destinatarios dentro de una transacción. Un destino inactivo rechaza el envío completo. La clave de solicitud permite reintentar sin duplicar copias y rechaza reutilizarla con texto, remitente o destinatarios distintos. Los recibos del comunicado y la auditoría son accesibles únicamente al equipo. No se permite a clientes enviar comunicados ni cambiar las preferencias de sonido de trabajadores.

- Migración `customer_portal`, que añade tablas, funciones y políticas sin reescribir pedidos ni precios.
- Migraciones `customer_provisioning_intents` y `customer_provisioning_service`, para la creación atómica de cuentas mediante Auth Admin y sus permisos de servidor.
- Migración `order_chat_events`, con tarjetas automáticas transaccionales y consulta protegida del estado actual del pedido.
- Migración `quick_chat_order_status`, con confirmación y entrega protegidas para el equipo y control de versión.
- Migración `staff_audio_and_broadcasts`, con preferencias personales de sonido, comunicados transaccionales, recibos privados y auditoría.
- Edge Function `portal-access`, que verifica la identidad real y el permiso de administrador antes de provisionar cuentas.
- Frontend publicado mediante el flujo habitual de GitHub Pages.
- La publicación Realtime incluye únicamente la tabla nueva `conversation_messages`; sus permisos se aplican también a las suscripciones.

En una instalación nueva, aplicar las migraciones y desplegar `supabase functions deploy portal-access --project-ref TU_PROYECTO`. Conservar la verificación JWT. La función usa las variables privadas incorporadas `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`; no requiere ninguna clave adicional en GitHub Pages. El flujo de Pages publica únicamente el frontend.

## Respaldo anterior

La copia local anterior al cambio corresponde al commit `63c3d94b3a159ce9644ca31e1adbc28f9e88ef8a`. Incluye código, historial Git y datos de la aplicación. Su restauración se verificó con 88 pedidos, 419 detalles, 990 auditorías y 11 perfiles. Los archivos de backup están excluidos del repositorio público. Consultar su LEEME para el alcance exacto.

La ampliación `con-fotos` agrega las siete fotografías privadas originales de Storage, verificadas por tamaño y SHA-256. No incluye credenciales de Auth, sesiones ni secretos SMTP; no reemplaza una copia nativa completa del servicio.

Para volver al frontend anterior, conservar las tablas nuevas y deshabilitar primero las cuentas de clientes. No eliminar pedidos ni reemplazar producción con un respaldo antiguo sin conservar previamente los movimientos posteriores.
