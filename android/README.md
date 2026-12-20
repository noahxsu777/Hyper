# ZyraxPlay para Android

Abre la carpeta android en Android Studio con JDK 17, SDK 35 y Gradle 8.9. Ejecuta `gradle assembleDebug` desde esa carpeta. La firma de prueba local será distinta de la APK distribuida.

La interfaz se construye con vistas nativas. RoomWire se conecta a la API de salas y al WebSocket de Fly. La WebView solo existe al abrir una plataforma. No se crea ninguna sesión Hyperbeam.

En Apps selecciona Netflix. Desde la portada, Ver juntos invita a abrir el sitio. Cuando estés en una página /watch/ con el título elegido, pulsa Ver juntos para compartir su identificador y sincronizar posición y pausa. Cada usuario usa su propia cuenta. La compatibilidad depende del sitio, del dispositivo y de que el elemento de vídeo esté accesible en el documento principal. YouTube admite vídeos y Twitch comparte el canal. Los demás sitios comparten un enlace por chat.

Para probar el protocolo, arranca el servidor Node en el puerto 3144 con una configuración de prueba. Compila RoomWire.java y la prueba de smoke/ en una JVM con org.json, OkHttp y Okio, y ejecuta app.zyraxplay.mobile.Check con -ea. No se necesitan cuentas de streaming para esa prueba.
