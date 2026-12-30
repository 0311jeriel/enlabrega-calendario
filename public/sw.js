// Service worker: guarda la app en el celular para que abra rápido y sin internet,
// y muestra las notificaciones que manda el programa de avisos (GitHub).
// Los eventos los guarda Firebase aparte (también funcionan sin conexión).
const CACHE = "enlabrega-cal-v22";
const ARCHIVOS = ["./", "index.html", "estilo.css", "app.js", "config.js", "manifest.webmanifest",
  "iconos/icono-192.png", "iconos/icono-512.png", "iconos/apple-touch-icon.png", "iconos/aviso-hoja-96.png",
  "iconos/entrada/intro.mp4", "iconos/entrada/intro.webm", "iconos/entrada/intro-final.jpg", "iconos/entrada/logo.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Primero la red (para recibir arreglos al momento); si no hay internet, la copia guardada.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match("index.html")))
  );
});

// ---------- Notificaciones ----------
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "En La Brega", {
    body: d.body || "",
    icon: "iconos/icono-192.png",
    badge: d.badge || "iconos/aviso-hoja-96.png",   // Android: silueta blanca de la barra de arriba (fondo transparente)
    tag: d.tag || undefined,
    data: { url: d.url || "./" }
  }));
});
// Al tocar la notificación: abre la app en el día del evento
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) return c.navigate(url).then(w => (w || c).focus()).catch(() => c.focus());
    return self.clients.openWindow(url);
  }));
});
