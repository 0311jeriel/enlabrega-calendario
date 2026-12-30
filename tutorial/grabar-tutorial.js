// Graba el video tutorial de la app como se ve en un iPhone 15 (393×852 pt, pantalla @3x).
// Usa la vista de prueba (?demo), así que no toca los datos reales del equipo.
// Uso:  node grabar-tutorial.js            (necesita Chrome y ffmpeg instalados)
const http = require("http"), fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process");
const puppeteer = require("puppeteer-core");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const FFMPEG = process.env.FFMPEG || "C:\\Users\\Student\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";
const PUBLICO = path.join(__dirname, "..", "public");
const CUADROS = path.join(__dirname, "cuadros");   // capturas temporales (se borran al final)
const FINAL = path.join(__dirname, "Tutorial calendario - iPhone.mp4");
const PUERTO = 5180;
const FOTO = path.join(__dirname, "foto-prueba.jpg");   // foto que se "manda" en el chat (se hace sola y se borra al final)
const esperar = ms => new Promise(r => setTimeout(r, ms));

// --- servidor local de la carpeta public ---
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json" };
const servidor = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(PUBLICO, path.normalize(p)); if (!f.startsWith(PUBLICO)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TIPOS[path.extname(f)] || "application/octet-stream" }); r.end(d); });
}).listen(PUERTO, "127.0.0.1");

// --- capa del iPhone (barra de estado, isla, rayita de abajo, toques, rótulos, pantalla de inicio) ---
function montarCapa() {
  const st = document.createElement("style");
  st.textContent = `
  /* zonas seguras del iPhone 15 (en Chrome no existen, se ponen a mano) */
  .login{padding-top:83px!important;padding-bottom:58px!important}
  .hero{padding-top:73px!important}
  main{padding-bottom:144px!important}
  .fab{bottom:56px!important}
  @media(max-width:600px){dialog{padding-bottom:34px!important;max-height:calc(100dvh - 71px)!important}}
  input::-webkit-calendar-picker-indicator{display:none}
  .toast{bottom:130px!important}
  #instalar{display:none!important}
  html{scroll-behavior:smooth}
  .sab-probe{padding-bottom:34px!important}   /* espacio de la rayita de abajo del iPhone */
  #pov{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;overflow:visible;color:#fff}
  #pov::backdrop{display:none}
  .pv-sb{position:absolute;top:0;left:0;right:0;height:54px;z-index:5;transition:color .3s}
  .pv-hora{position:absolute;left:0;width:132px;top:18px;text-align:center;font:600 17px/1 Inter,"Segoe UI",system-ui;letter-spacing:-.2px}
  .pv-isla{position:absolute;top:11px;left:50%;width:126px;height:37px;margin-left:-63px;background:#000;border-radius:20px}
  .pv-ico{position:absolute;right:26px;top:19px;display:flex;gap:6px;align-items:center}
  .pv-ico svg{display:block}
  .pv-home{position:absolute;bottom:8px;left:50%;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:#000;z-index:5;transition:background .3s}
  #pov.oscuro .pv-home{background:#fff}
  #pov.claro .pv-sb{color:#000}
  .pv-toque{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:#8a8a8a73;border:2px solid #ffffffcc;box-shadow:0 2px 10px #0004;z-index:8;animation:pvToque .55s ease-out forwards}
  @keyframes pvToque{0%{transform:scale(.6);opacity:0}25%{transform:scale(1);opacity:1}70%{opacity:1}100%{transform:scale(1.25);opacity:0}}
  .pv-dedo{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:#8a8a8a73;border:2px solid #ffffffcc;box-shadow:0 2px 10px #0004;z-index:8;transition:opacity .2s}
  .pv-rot{display:block!important;position:absolute;left:50%;transform:translate(-50%,8px);opacity:0;z-index:7;width:max-content;max-width:350px;text-align:center;
    background:#141414e6;color:#fff;font:600 16px/1.35 Poppins,system-ui;padding:12px 18px;border-radius:18px;box-shadow:0 10px 30px #0006;border:1px solid #ffffff1a;
    backdrop-filter:blur(10px);transition:opacity .3s,transform .3s}
  .pv-rot.ver{opacity:1;transform:translate(-50%,0)}
  .pv-rot b{color:#8fd12a;display:inline!important;font-weight:800}
  .pv-rot.abajo{bottom:118px}.pv-rot.arriba{top:150px}.pv-rot.medio{top:46%}
  /* pantalla de inicio */
  .pv-inicio{position:absolute;inset:0;z-index:4;background:radial-gradient(90% 60% at 20% 10%,#3d7a0a 0%,transparent 60%),radial-gradient(80% 60% at 90% 90%,#1e4d6b 0%,transparent 60%),linear-gradient(160deg,#16301a,#0d1b24);transition:opacity .35s}
  .pv-grid{position:absolute;top:74px;left:24px;right:24px;display:grid;grid-template-columns:repeat(4,1fr);row-gap:26px;justify-items:center}
  .pv-app{display:flex;flex-direction:column;align-items:center;gap:6px;width:72px}
  .pv-app i{width:62px;height:62px;border-radius:15px;display:grid;place-items:center;font-size:30px;font-style:normal;box-shadow:0 2px 6px #0003;background-size:cover}
  .pv-app span{font:500 12px/1 Inter,"Segoe UI",system-ui;color:#fff;text-shadow:0 1px 2px #0006;white-space:nowrap}
  .pv-dock{position:absolute;left:12px;right:12px;bottom:14px;height:94px;border-radius:32px;background:#ffffff38;backdrop-filter:blur(20px);display:flex;justify-content:space-around;align-items:center;padding:0 10px}
  .pv-dock .pv-app span{display:none}
  .pv-busca{position:absolute;bottom:124px;left:50%;transform:translateX(-50%);font:600 13px Inter,system-ui;background:#ffffff38;padding:6px 14px;border-radius:14px;backdrop-filter:blur(10px)}
  .pv-abre{position:absolute;z-index:6;background:#121212 url(iconos/apple-touch-icon.png) center/40% no-repeat;transition:all .42s cubic-bezier(.3,.7,.2,1)}
  .pv-fin{position:absolute;inset:0;z-index:9;display:grid;place-content:center;justify-items:center;gap:14px;background:#121212;opacity:0;transition:opacity .5s;color:#efefef;font:800 24px/1.2 Poppins,system-ui;text-align:center}
  .pv-fin img{width:230px}
  .pv-fin small{font:500 15px Poppins;color:#b9bdb4}
  .pv-fin.ver{opacity:1}`;
  document.head.append(st);
  const f = document.createElement("link"); f.rel = "stylesheet"; f.href = "https://fonts.googleapis.com/css2?family=Inter:wght@500;600&display=swap"; document.head.append(f);

  const bars = `<svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>`;
  const wifi = `<svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor"><path d="M8.5 2.3c2.4 0 4.6.9 6.3 2.5l1.2-1.2A10.6 10.6 0 0 0 8.5.6 10.6 10.6 0 0 0 1 3.6l1.2 1.2a9 9 0 0 1 6.3-2.5Zm0 3.4c1.5 0 2.8.5 3.9 1.5l1.2-1.2a7.3 7.3 0 0 0-10.2 0l1.2 1.2c1.1-1 2.4-1.5 3.9-1.5Zm0 3.4c.6 0 1.1.2 1.5.6L8.5 11.2 7 9.7c.4-.4.9-.6 1.5-.6Z"/></svg>`;
  const bat = `<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="9" rx="2.4" fill="currentColor"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" opacity=".45"/></svg>`;
  const ico = (e, n, bg) => `<div class="pv-app"><i style="background:${bg}">${e}</i><span>${n}</span></div>`;
  const capa = document.createElement("div"); capa.id = "pov"; capa.popover = "manual";
  capa.innerHTML = `
   <div class="pv-inicio" id="pv-inicio">
     <div class="pv-grid">
       ${ico("📷", "Cámara", "linear-gradient(#d9d9d9,#9a9a9a)")}${ico("🖼️", "Fotos", "#fff")}${ico("🗓️", "Calendario", "#fff")}${ico("⏰", "Reloj", "#1c1c1e")}
       ${ico("🌤️", "Clima", "linear-gradient(#4aa3ff,#1e6fd9)")}${ico("📝", "Notas", "linear-gradient(#fff 30%,#fbe58a)")}${ico("🎵", "Música", "linear-gradient(#ff5a6e,#e3214a)")}${ico("🎬", "Videos", "#1c1c1e")}
       <div class="pv-app" id="pv-icono"><i style="background-image:url(iconos/apple-touch-icon.png)"></i><span>En La Brega</span></div>
     </div>
     <div class="pv-busca">🔍 Buscar</div>
     <div class="pv-dock">${ico("📞", "", "linear-gradient(#6be37a,#2fbf4a)")}${ico("🧭", "", "#fff")}${ico("💬", "", "linear-gradient(#6be37a,#2fbf4a)")}${ico("🎧", "", "linear-gradient(#ff5a6e,#e3214a)")}</div>
   </div>
   <div class="pv-sb"><div class="pv-hora">9:41</div><div class="pv-isla"></div><div class="pv-ico">${bars}${wifi}${bat}</div></div>
   <div class="pv-home"></div>
   <div class="pv-rot" id="pv-rot"></div>
   <div class="pv-fin" id="pv-fin"><img src="iconos/entrada/logo.png" alt=""><div>¡Listo! Ya sabes usar<br>el calendario</div><small>enlabrega-calendario.web.app</small></div>`;
  document.body.append(capa); capa.showPopover();
  capa.classList.add("oscuro");

  // la capa siempre encima: al abrir un diálogo (que va a la "capa superior"), se vuelve a subir
  const subir = () => requestAnimationFrame(() => { try { capa.hidePopover(); capa.showPopover(); } catch {} });
  const mo = new MutationObserver(subir);
  document.querySelectorAll("dialog").forEach(d => mo.observe(d, { attributes: true, attributeFilter: ["open"] }));
  // rayita de abajo blanca sobre fondo oscuro (entrada / pantalla de inicio)
  setInterval(() => {
    const osc = !document.getElementById("pv-inicio").hidden || !document.getElementById("login").hidden || document.getElementById("pv-fin").classList.contains("ver");
    capa.classList.toggle("oscuro", osc);
  }, 100);

  window.pov = {
    toque(x, y) { const t = document.createElement("div"); t.className = "pv-toque"; t.style.left = x + "px"; t.style.top = y + "px"; capa.append(t); setTimeout(() => t.remove(), 700); },
    dedo(x, y, on) { let d = document.getElementById("pv-dedo"); if (!d) { d = document.createElement("div"); d.id = "pv-dedo"; d.className = "pv-dedo"; capa.append(d); }
      d.style.left = x + "px"; d.style.top = y + "px"; d.style.opacity = on ? 1 : 0; },
    rotulo(txt, pos) { const r = document.getElementById("pv-rot");
      if (!txt) { r.classList.remove("ver"); return; }
      const poner = () => { r.className = "pv-rot " + (pos || "abajo"); r.innerHTML = txt; requestAnimationFrame(() => r.classList.add("ver")); };
      if (r.classList.contains("ver")) { r.classList.remove("ver"); setTimeout(poner, 260); } else poner(); },
    abrirApp() {
      const i = document.querySelector("#pv-icono i").getBoundingClientRect(), a = document.createElement("div");
      a.className = "pv-abre"; Object.assign(a.style, { left: i.left + "px", top: i.top + "px", width: i.width + "px", height: i.height + "px", borderRadius: "15px" });
      capa.append(a);
      requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(a.style, { left: 0, top: 0, width: "100vw", height: "100vh", borderRadius: "48px" })));
      setTimeout(() => { document.getElementById("pv-inicio").hidden = true; a.style.opacity = 0; a.style.backgroundSize = "0"; }, 520);
      setTimeout(() => a.remove(), 900);
    },
    fin() { document.getElementById("pv-fin").classList.add("ver"); }
  };
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true,
    args: ["--hide-scrollbars", "--force-color-profile=srgb", "--lang=es-419", "--disable-features=Translate"]
  });
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"
  });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "no-preference" }]);
  await page.emulateTimezone("America/Puerto_Rico");
  await page.goto(`http://127.0.0.1:${PUERTO}/?demo`, { waitUntil: "networkidle0" });
  await page.evaluate(montarCapa);
  // Pantalla de entrada antes del calendario; textos como los vería alguien del equipo
  await page.evaluate(() => {
    document.getElementById("app").hidden = true; document.getElementById("login").hidden = false;
    document.getElementById("status").textContent = "Buenas tardes · 1 evento hoy";
    document.getElementById("who").textContent = "tucorreo@gmail.com";
    document.getElementById("rol").textContent = "Editor";
    document.getElementById("vistaHint").hidden = true;
    // "Entrar" en la vista de prueba: pasa al calendario sin Firebase
    document.getElementById("loginFrm").addEventListener("submit", e => {
      e.preventDefault(); e.stopImmediatePropagation();
      document.getElementById("login").hidden = true; document.getElementById("app").hidden = false; scrollTo(0, 0);
    }, true);
  });
  await page.evaluateHandle("document.fonts.ready");
  await esperar(800);

  // --- ayudantes ---
  const caja = async sel => { const el = await page.waitForSelector(sel, { visible: true, timeout: 8000 }); return el.boundingBox(); };
  const verEnPantalla = async sel => {
    if (await page.$eval(sel, el => !!el.closest("#chatBox"))) return;   // el chat ya cabe en la pantalla
    const dentro = await page.$eval(sel, el => { const r = el.getBoundingClientRect(); return r.top > 70 && r.bottom < innerHeight - 60; });
    if (!dentro) { await page.$eval(sel, el => el.scrollIntoView({ block: "center", behavior: "smooth" })); await esperar(700); }
  };
  const tocar = async (sel, pausa = 650) => {
    await verEnPantalla(sel);
    const b = await caja(sel), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.evaluate((x, y) => pov.toque(x, y), x, y); await esperar(170);
    await page.touchscreen.tap(x, y); await esperar(pausa);
  };
  const escribir = async (sel, txt) => { await tocar(sel, 250); await page.keyboard.type(txt, { delay: 75 }); await esperar(350); };
  const poner = async (sel, valor, ev = "input") => {   // campos de fecha/hora/lista (en el iPhone son ruedas)
    await tocar(sel, 300);
    await page.$eval(sel, (el, v, ev) => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); el.blur(); }, valor, ev);
    await esperar(500);
  };
  const rotulo = async (txt, pos = "abajo", ms = 2200) => { await page.evaluate((t, p) => pov.rotulo(t, p), txt, pos); await esperar(ms); };
  const marcar = (sel, texto, nombre) => page.evaluate((s, t, n) => {   // pone una etiqueta para tocar un elemento por su texto
    const el = [...document.querySelectorAll(s)].find(e => e.textContent.includes(t)); if (el) el.dataset.tut = n; return !!el;
  }, sel, texto, nombre);
  const deslizar = async (sel, dx) => {
    const b = await caja(sel), y = b.y + b.height * .55, x0 = b.x + b.width / 2 - dx / 2;
    await page.evaluate((x, y) => pov.dedo(x, y, true), x0, y);
    await page.touchscreen.touchStart(x0, y);
    for (let i = 1; i <= 12; i++) { const x = x0 + dx * i / 12; await page.touchscreen.touchMove(x, y); await page.evaluate((x, y) => pov.dedo(x, y, true), x, y); await esperar(18); }
    await page.touchscreen.touchEnd(); await page.evaluate(() => pov.dedo(0, 0, false)); await esperar(700);
  };
  const subir = async () => { await page.evaluate(() => scrollTo({ top: 0, behavior: "smooth" })); await esperar(700); };
  const dias = await page.evaluate(() => {
    const k = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    return { hoy: k(0), grab: k(2) };
  });

  // Foto de ejemplo para el chat (fondo de la marca con el logo)
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "gradients=s=1200x900:c0=0x161616:c1=0x3d7a0a:x0=0:y0=0:x1=1200:y1=900:n=2,trim=end_frame=1",
    "-i", path.join(PUBLICO, "iconos", "entrada", "logo.png"), "-filter_complex", "[1]scale=520:-1[l];[0][l]overlay=(W-w)/2:(H-h)/2", "-frames:v", "1", FOTO]);

  // ================= GRABACIÓN =================
  // Captura cada cuadro a resolución completa del iPhone (1179×2556) con su hora exacta
  fs.rmSync(CUADROS, { recursive: true, force: true }); fs.mkdirSync(CUADROS);
  const cdp = await page.createCDPSession(), cuadros = [], escrituras = [];
  cdp.on("Page.screencastFrame", f => {
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    const archivo = path.join(CUADROS, String(cuadros.length).padStart(6, "0") + ".jpg");
    cuadros.push({ t: f.metadata.timestamp, archivo });
    escrituras.push(fs.promises.writeFile(archivo, Buffer.from(f.data, "base64")));
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 94, maxWidth: 1179, maxHeight: 2556, everyNthFrame: 1 });
  const rec = { stop: async () => { await esperar(300); await cdp.send("Page.stopScreencast"); await Promise.all(escrituras); } };
  await esperar(900);

  // 1. Abrir desde la pantalla de inicio
  await rotulo("Abre <b>En La Brega</b> desde tu pantalla de inicio", "medio", 1900);
  await tocar("#pv-icono i", 150); await page.evaluate(() => { pov.rotulo(""); pov.abrirApp(); }); await esperar(1300);

  // 2. Entrar
  await rotulo("La primera vez, entra con tu <b>correo</b> y <b>contraseña</b>", "arriba", 1500);
  await escribir("#l-email", "tucorreo@gmail.com");
  await escribir("#l-pass", "brega2026");
  await tocar("#l-ojo", 700); await tocar("#l-ojo", 300);
  await rotulo("");
  await tocar("#l-entrar", 1200);

  // 3. El calendario
  await rotulo("Este es el <b>calendario del equipo</b>.<br>Los puntitos son los eventos de cada día", "abajo", 2900);
  await rotulo("Los <b>colores</b> son el tipo:<br>grabación, reunión, publicación…", "abajo", 2600);
  await rotulo("Toca un <b>día</b> para ver lo que hay", "abajo", 1300);
  await tocar(`[data-k="${dias.grab}"]`, 500);
  await rotulo("");
  await page.$eval("#diaLista", el => el.closest(".box").scrollIntoView({ block: "center", behavior: "smooth" })); await esperar(900);
  await rotulo("Aquí sale todo lo de ese día", "arriba", 2300);
  await page.$eval("#proximos", el => el.closest(".box").scrollIntoView({ block: "center", behavior: "smooth" })); await esperar(900);
  await rotulo("Y en <b>Próximos</b>, lo que viene,<br>con cuántos días faltan", "arriba", 2700);
  await rotulo(""); await subir();

  // 4. Cambiar de mes
  await rotulo("Desliza ← → para cambiar de mes", "abajo", 1000);
  await deslizar("#calBox", -230); await esperar(700);
  await rotulo("Los <b>feriados</b> de Puerto Rico salen en rojo", "abajo", 2300);
  await rotulo("Toca <b>Hoy</b> para volver", "abajo", 900);
  await tocar("#hoyBtn", 900);

  // 5. Leyenda
  await rotulo("Toca un tipo para ver <b>todos</b> sus eventos", "abajo", 1100);
  await tocar('#legend [data-tipo="grabacion"]', 2200);
  await rotulo(""); await tocar("#tipo-cerrar", 700);

  // 6. Ficha del evento
  await marcar("#proximos .ev", "Grabación episodio 2", "grab");
  await rotulo("Toca un evento para ver <b>todos los detalles</b>", "arriba", 1100);
  await tocar('#proximos [data-tut="grab"]', 1500);
  await rotulo("El lugar abre el mapa y los enlaces se pueden tocar", "arriba", 2500);
  await rotulo("Marca si <b>vas</b> o no puedes", "arriba", 900);
  await tocar("#v-voy", 1500);
  await rotulo("Añade <b>pendientes</b> y márcalos cuando estén", "arriba", 900);
  await escribir("#v-tareaTxt", "Llevar micrófonos");
  await page.keyboard.press("Enter"); await esperar(600);
  await escribir("#v-tareaTxt", "Confirmar invitado");
  await page.keyboard.press("Enter"); await esperar(600);
  await tocar('#v-tareas input[data-i="0"]', 1200);
  await rotulo("Deja <b>comentarios</b> para el equipo", "arriba", 800);
  await escribir("#v-comTxt", "Perfecto, llego a las 5:45");
  await tocar('#v-comFrm button[type="submit"]', 1300);
  await verEnPantalla("#v-cal");
  await rotulo("<b>📅 Calendario</b> lo añade al calendario de tu iPhone, y <b>Compartir</b> lo manda por WhatsApp", "arriba", 3300);
  await rotulo(""); await tocar("#v-cerrar", 800);

  // 7. Crear un evento
  await rotulo("Para añadir algo, toca <b>+</b>", "arriba", 1000);
  await tocar("#fab", 1000);
  await rotulo("");
  await escribir("#f-titulo", "Reunión de guion");
  await tocar('#f-tipos [data-t="reunion"]', 600);
  await poner("#f-fecha", dias.grab);
  await poner("#f-hora", "19:00"); await poner("#f-fin", "20:00");
  await verEnPantalla("#f-choque");
  await rotulo("Si choca con otro evento, <b>te avisa</b>", "arriba", 2500);
  await poner("#f-hora", "15:00"); await poner("#f-fin", "16:00");
  await rotulo("Puedes <b>repetirlo</b> cada semana, cada 2 semanas o cada mes", "arriba", 1200);
  await poner("#f-rep", "7", "change"); await esperar(300);
  await page.$eval("#f-veces", el => { el.value = "3"; el.dispatchEvent(new Event("input", { bubbles: true })); }); await esperar(700);
  await rotulo("");
  await escribir("#f-lugar", "Zoom");
  await escribir("#f-quien", "Todos");
  await tocar("#f-guardar", 900);
  await rotulo("¡Listo! Se crearon las 3 reuniones ✓", "arriba", 2200);
  await rotulo("");

  // 8. Agenda
  await tocar("#vAgenda", 1200);
  await rotulo("En <b>Agenda</b> lo ves todo en una lista", "abajo", 2200);
  await rotulo("Y puedes <b>buscar</b> por título, lugar o persona", "abajo", 800);
  await escribir("#buscar", "lockward"); await esperar(1600);
  await page.$eval("#buscar", el => { el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); el.blur(); }); await esperar(500);
  await rotulo("");

  // 8b. Chat del equipo
  await rotulo("En <b>Chat</b> el equipo habla y se pasa cosas", "abajo", 1100);
  await tocar("#vChat", 1300);
  await rotulo("Manden <b>fotos, videos cortos y archivos</b>:<br>PDFs, presentaciones, audios…", "arriba", 3000);
  await rotulo("Las <b>propuestas</b> salen en amarillo.<br>Vota con 👍 o 👎", "arriba", 1200);
  await tocar('[data-voto="si"][data-id="m4"]', 1500);
  await rotulo("");
  await escribir("#chatTxt", "Me encanta la portada");
  await tocar("#chatEnviar", 1100);
  await rotulo("Con 📎 mandas una foto o un archivo", "arriba", 1000);
  const [elegir] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), tocar("#chatClip", 300)]);
  await elegir.accept([FOTO]); await esperar(1300);
  await rotulo("");
  await escribir("#chatTxt", "Así quedó el set hoy");
  await tocar("#chatEnviar", 1700);
  await rotulo("Con 💡 lo mandas como <b>propuesta</b> para que el equipo vote", "arriba", 1000);
  await tocar("#chatProp", 700);
  await rotulo("");
  await escribir("#chatTxt", "¿Y si invitamos a un productor?");
  await tocar("#chatEnviar", 1500);
  await rotulo("Cuando alguien escribe, a los demás<br><b>les llega una notificación</b> al momento", "arriba", 3200);
  await rotulo(""); await tocar("#vMes", 900);

  // 9. Borrar y deshacer
  await marcar("#proximos .ev", "Subir clip de Lockward", "clip");
  await rotulo("Para cambiar o borrar, abre el evento y toca <b>Editar</b>", "arriba", 1000);
  await tocar('#proximos [data-tut="clip"]', 1100);
  await tocar("#v-editar", 1000);
  await rotulo("");
  await tocar("#f-borrar", 900); await tocar("#f-borrar", 700);
  await rotulo("¿Te equivocaste? Toca <b>Deshacer</b>", "arriba", 900);
  await tocar("#toast-btn", 1600);
  await rotulo(""); await subir();

  // 10. Perfil y avisos
  await rotulo("Toca el <b>logo</b> para tu perfil", "abajo", 900);
  await tocar("#perfil", 1100);
  await rotulo("Toca <b>Activar notificaciones</b>: te avisa un día antes, una hora antes, cuando hay cambios y cuando escriben en el chat", "arriba", 4200);
  await rotulo(""); await tocar("#perfil-cerrar", 900);

  // Final
  await page.evaluate(() => pov.fin()); await esperar(3000);
  await rec.stop();
  await browser.close(); servidor.close();

  // Lista con la duración real de cada cuadro → video a velocidad real
  let lista = "ffconcat version 1.0\n";
  cuadros.forEach((c, i) => {
    const dur = i < cuadros.length - 1 ? cuadros[i + 1].t - c.t : 2;
    lista += `file '${c.archivo.replace(/\\/g, "/")}'\nduration ${dur.toFixed(4)}\n`;
  });
  lista += `file '${cuadros.at(-1).archivo.replace(/\\/g, "/")}'\n`;
  const listaTxt = path.join(CUADROS, "lista.txt"); fs.writeFileSync(listaTxt, lista);
  const seg = cuadros.at(-1).t - cuadros[0].t;
  console.log(`Cuadros: ${cuadros.length} en ${seg.toFixed(1)} s (${(cuadros.length / seg).toFixed(1)} por segundo)`);
  // MP4 para el teléfono (H.264, 1080×2340, se ve en iPhone, Android y WhatsApp)
  execFileSync(FFMPEG, ["-v", "error", "-y", "-safe", "0", "-f", "concat", "-i", listaTxt,
    "-vf", "scale=1080:2340:flags=lanczos,fps=30,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-movflags", "+faststart", FINAL]);
  fs.rmSync(CUADROS, { recursive: true, force: true }); fs.rmSync(FOTO, { force: true });
  console.log("Listo:", FINAL);
})().catch(e => { console.error(e); servidor.close(); process.exit(1); });
