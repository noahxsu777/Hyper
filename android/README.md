# ZyraxPlay para Android

Abre la carpeta android en Android Studio con JDK 17, SDK 35 y Gradle 8.9. Ejecuta `gradle assembleDebug` desde esa carpeta. La firma de prueba local será distinta de la APK distribuida.

La interfaz se construye con vistas nativas. RoomWire se conecta a la API de salas y al WebSocket de Fly. La WebView solo existe al abrir una plataforma. No se crea ninguna sesión Hyperbeam.

En la versión 2.1 el anfitrión elige Netflix en Apps y se anuncia la apertura a toda la sala. Los invitados que están siguiendo la sala reciben la selección al entrar o reconectar. Cada persona inicia sesión por separado. El menú de tres puntos incluye acceso directo al inicio de sesión de Netflix.

Cuando el vídeo se reproduce en una ruta /watch/ del anfitrión, el cliente envía solo el identificador numérico del título, la posición y el estado de reproducción. La pantalla de acceso, las cookies y las direcciones privadas se quedan en el dispositivo. Si el invitado está iniciando sesión, puede tocar Unirme cuando termine. La sincronización requiere un reproductor accesible en la página principal y que Netflix permita la reproducción en el dispositivo. Para YouTube sigue disponible Ver juntos. Twitch comparte el canal y los demás sitios permiten enviar enlaces por chat.

Para probar el protocolo, arranca el servidor Node en el puerto 3144 con una configuración de prueba. Compila RoomWire.java y la prueba de smoke/ en una JVM con org.json, OkHttp y Okio, y ejecuta app.zyraxplay.mobile.Check con -ea. No se necesitan cuentas de streaming para esa prueba.
