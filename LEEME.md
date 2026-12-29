# App: calendario de En La Brega

Esta es una app que se instala en el celular desde el navegador (una PWA). Usa **Firebase** de Google para guardar los eventos y para tener el sitio donde vive la app. Es gratis.

## Qué hay aquí
- `public\`: la app (index.html, estilo.css, app.js, config.js, sw.js, manifest y los íconos).
- `firestore.rules`: las reglas de seguridad. Aquí se dice quiénes del equipo pueden ver y editar el calendario.
- `firebase.json`: la configuración para subir la app.

## Vista previa sin Firebase
Abre `index.html?demo` con un servidor local. Muestra ejemplos que no se guardan.

## Pasos que faltan (una sola vez)
1. Jeriel crea el proyecto en https://console.firebase.google.com con su cuenta de Google. Nombre: `enlabrega-calendario`.
2. Dentro del proyecto:
   - **Authentication**: activar el método "Correo electrónico/contraseña".
   - **Firestore Database**: crearla en modo producción, en la ubicación `us-east1`.
   - **Configuración del proyecto > Tus apps > Web (</>)**: registrar la app y copiar `firebaseConfig` en `public\config.js`.
3. Poner los correos del equipo en `firestore.rules`.
4. En la terminal:
   - `firebase login`
   - `firebase use --add` (escoger el proyecto)
   - `firebase deploy`
5. La app queda en `https://<proyecto>.web.app`.

## Instalarla en el celular
- **iPhone:** abrir el enlace en Safari > Compartir > "Agregar a pantalla de inicio".
- **Android:** abrir el enlace en Chrome > los tres puntitos > "Instalar app".

Cada persona crea su cuenta en la app con el correo que está en la lista y una contraseña.

## Permisos (solo la cuenta de Jeriel)
- La app está en https://enlabrega-calendario.web.app
- Solo la cuenta 0311jerielm@gmail.com ve el botón **Equipo** y puede cambiar quién entra.
- Cuando alguien crea su cuenta sin estar en la lista, aparece en **Equipo > Pidiendo acceso**. Desde ahí se toca **Aprobar** o **Rechazar**.
- En el mismo panel se puede **Quitar** a alguien o **Añadir** un correo a mano.
- Hay dos niveles:
  - **Editor:** añade, cambia y borra fechas.
  - **Solo ver:** ve el calendario sin cambiar nada.
  - Para cambiarle el nivel a alguien, se toca el botón de su nivel en la lista.
- La regla que dice quién es el admin está en `firestore.rules` (función `esAdmin`) y en `app.js` (constante `ADMIN`).
