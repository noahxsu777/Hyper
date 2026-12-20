# ZyraxPlay Android 3.0

Abre android en Android Studio con JDK 17, SDK 35 y Gradle 8.9. Ejecuta `gradle assembleDebug` desde esa carpeta. La firma local de desarrollo será distinta a la de la APK distribuida.

Los participantes necesitan la versión 3.0. La interfaz, la lista de salas, el chat y los controles usan vistas nativas. El líder selecciona una de las once plataformas y cada Android abre su propio WebView. Una dirección de vídeo reconocida se comparte automáticamente. Las credenciales, la suscripción y el acceso al contenido se gestionan en cada teléfono. Los invitados pueden volver a seguir al líder tocando Sala.

Watch.java contiene los patrones de rutas públicas. No se envían URL completas con datos de sesión. Las rutas desconocidas se quedan en el dispositivo. El control requiere que la página exponga el vídeo HTML5 en el documento o un marco del mismo origen. Si hay anuncios privados, DRM, permisos pendientes, reproducción en directo o reproductores externos, la sincronización puede ser parcial. Cada dispositivo puede requerir un toque inicial. No se transmite ni captura pantalla.

RoomWire conecta por WebSocket con el servidor existente. El servidor en esta rama anuncia nativeWatch y acepta una única orden webview del propietario. En servidores anteriores la APK reutiliza el reloj y el campo de título del modo Netflix con un identificador ZP3, por lo que los clientes antiguos pueden mostrar Netflix por error. En ese modo hay un máximo de 150 caracteres de ruta y se mantienen los permisos anteriores del servidor. Usa salas nuevas sin moderadores heredados. El cambio de servidor requiere desplegar el código de esta rama.

Para probar el protocolo, inicia Node en el puerto 3144 con una configuración de prueba. Compila RoomWire.java, Watch.java y smoke/Check.java en una JVM con org.json, OkHttp y Okio y ejecuta app.zyraxplay.mobile.Check con -ea. La prueba verifica el protocolo para las once plataformas y no reproduce contenido comercial.

En la versión 3.1, arrastra el control central de la sala hacia arriba para dar más espacio al chat o hacia abajo para agrandar el vídeo. Un toque conserva la acción anterior. El tamaño es local y se guarda por orientación. En el menú de tres puntos, Tamaño del reproductor permite elegir un ajuste o restaurar el modo automático. Para verificar los límites y la persistencia de la proporción, compila PlayerSplit.java con smoke/SplitCheck.java y ejecuta app.zyraxplay.mobile.SplitCheck con -ea.

La versión 3.2 notifica cambios de página y eventos de vídeo mediante un canal local de WebView. El canal solo pide volver a leer el estado. Hay un sondeo de respaldo y compensación aproximada de la demora de red. Pelis Juanita conserva los selectores públicos de título y episodio, con una segunda búsqueda en metadatos de la misma procedencia. El menú Diagnóstico de sincronización muestra una plantilla sin valores de consulta ni cookies. Solo página significa que no se detectó un vídeo controlable, incluso si la página coincide en ambos dispositivos.

### Android 3.3

La app usa AndroidX WebKit para instalar el controlador de vídeo en los documentos HTTPS cuando el WebView admite DOCUMENT_START_SCRIPT. Los marcos visibles comunican el tiempo y el estado del vídeo a través de MessageChannel. El reproductor del invitado puede empezar desde una portada sin metadatos y ajustar la posición en cuanto se conozca la duración. Tras tres intentos de inicio desde la portada, la app pide tocar el vídeo. En WebView antiguos sigue disponible el control del documento principal y de los marcos del mismo origen.

La opción Diagnóstico de sincronización indica si está disponible el controlador de marcos. La compatibilidad depende del proveedor del vídeo, de sus permisos de reproducción y de la versión de WebView.

Las pruebas de navegador en smoke/ requieren Playwright con Chromium. Desde android ejecuta `node smoke/frames.cjs prueba.webm` y `node smoke/cover.cjs prueba.webm` con un vídeo WebM local de al menos 20 segundos. Se simulan dos orígenes incrustados y un reproductor que crea el vídeo al pulsar su portada.

### Android 3.4

Actualiza ambos teléfonos. En Ajustes, «Seguir desplazamiento del líder» viene activado. Se comparte la posición proporcional de la página o del panel desplazable más reciente. Dos catálogos personalizados pueden tener contenido diferente. El diagnóstico indica el envío o la recepción de la posición. El chat y los formularios quedan fuera del seguimiento.

La sala usa el evento viewport cuando el servidor anuncia nativeWatch. Con el protocolo anterior se codifican la ruta y la posición en el campo de título sin cambiar el reloj de reproducción. Los clientes antiguos no interpretan el formato Z4. Se conserva el reproductor activo al desplazar la página y se reintenta la conexión de los marcos HTTPS. Si el proveedor exige un toque local, pulsa el vídeo en ese dispositivo.

Desde android ejecuta `node smoke/viewport.cjs` para probar dos tamaños de pantalla y un panel anidado.

### Android 3.5

En modo local, el botón de la sala envía la orden aunque el vídeo aún no tenga metadatos. Hay una ventana de espera de 12 segundos en el líder y un nuevo ciclo de inicio al aparecer los metadatos en el invitado. Los botones reconocidos de inicio en portadas incrustadas también notifican la intención de reproducir.

Para compartir una única imagen, el líder abre una ficha y elige **••• → Pantalla compartida · Hyperbeam**. La sesión es opcional y consume minutos. El servidor reutiliza la máquina de la sala cuando existe. Se abre la ruta pública compatible o la portada, sin transferir cookies del teléfono. Inicia la película dentro de la pantalla compartida. Todos los asistentes ven la sesión y los invitados de esta app tienen la entrada desactivada en el cliente. Evita mostrar datos sensibles. Al terminar usa **••• → Cerrar pantalla para todos** para liberar la sesión. Salir del chat puede dejar la máquina activa hasta que venza su tiempo de espera. Las restricciones del proveedor, la disponibilidad de máquinas y el DRM siguen aplicando.

Pruebas adicionales desde android con Playwright y Chromium instalados

- `node smoke/start.cjs prueba.webm` simula la creación tardía del vídeo.
- `node smoke/screen.cjs` prueba ambos roles y reconexión con un SDK simulado.
- El argumento opcional `shared` de Check se usa solo con el servidor local configurado con HYPERBEAM_API_URL=http://127.0.0.1:3235 y el simulador `node smoke/mock-screen.cjs`.
