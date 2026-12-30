// En La Brega · Calendario del equipo
// Firebase (Auth con correo y contraseña + Firestore). La configuración está en config.js
import { firebaseConfig, vapidPublica } from "./config.js";
const V = "https://www.gstatic.com/firebasejs/11.0.2/";
const DEMO = new URLSearchParams(location.search).has("demo");   // vista previa sin Firebase
const SIN_CONFIG = !firebaseConfig.apiKey || firebaseConfig.apiKey === "PENDIENTE";
let auth = null, col = null, db = null, FA = null, FS = null;
const ADMIN = "0311jerielm@gmail.com";   // solo esta cuenta maneja los permisos
const VERSION = 14;                        // súbela junto con CACHE en sw.js en cada cambio
let unsubAdmin = [];
const TIPOS = { grabacion:["Grabación","#5f9c12"], reunion:["Reunión","#2f6fd6"], publicacion:["Publicación","#d6862f"],
                entrevista:["Entrevista","#a03fc4"], otro:["Otro","#6b6b6b"] };
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const hoy = () => key(new Date());
const hora12 = h => { if (!h) return ""; let [H, M] = h.split(":").map(Number); const ap = H < 12 ? "am" : "pm"; H = H % 12 || 12; return H + ":" + pad(M) + " " + ap; };
const largo = k => { const d = parse(k); return DIAS[d.getDay()] + " " + d.getDate() + " de " + MESES[d.getMonth()]; };
const color = e => (TIPOS[e.tipo] || TIPOS.otro)[1];

let ver = new Date(); ver.setDate(1);
let sel = hoy();
let eventos = [];
let editId = null;
let unsub = null;

if ($("version")) $("version").textContent = "Versión " + VERSION;
$("legend").innerHTML = Object.entries(TIPOS).map(([k, [n, c]]) => `<button type="button" data-tipo="${k}" aria-label="Ver todos: ${n}"><i style="--c:${c}"></i>${n}</button>`).join("");
$("f-tipo").innerHTML = Object.entries(TIPOS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join("");

/* ---------- Entrada ---------- */
const errores = {
  "auth/invalid-credential": "Correo o contraseña incorrectos.",
  "auth/wrong-password": "Contraseña incorrecta.",
  "auth/user-not-found": "No hay cuenta con ese correo. Toca “crear mi cuenta”.",
  "auth/email-already-in-use": "Ese correo ya tiene cuenta. Entra con tu contraseña.",
  "auth/weak-password": "La contraseña necesita por lo menos 6 caracteres.",
  "auth/invalid-email": "Ese correo no es válido.",
  "auth/network-request-failed": "No hay conexión a internet.",
  "auth/too-many-requests": "Demasiados intentos. Espera un rato y vuelve a tratar."
};
const msg = e => errores[e?.code] || "Algo salió mal. Intenta otra vez.";

$("loginFrm").addEventListener("submit", async ev => {
  ev.preventDefault();
  $("l-err").textContent = ""; $("l-entrar").disabled = true;
  if (!auth) { $("l-err").textContent = "La app todavía no está conectada a Firebase."; $("l-entrar").disabled = false; return; }
  try { await FA.signInWithEmailAndPassword(auth, $("l-email").value.trim(), $("l-pass").value); }
  catch (e) { $("l-err").textContent = msg(e); }
  finally { $("l-entrar").disabled = false; }
});
$("l-crear").onclick = async () => {
  const email = $("l-email").value.trim(), pass = $("l-pass").value;
  if (!email || pass.length < 6) { $("l-err").textContent = "Escribe tu correo y una contraseña de 6 caracteres o más, y toca otra vez."; return; }
  $("l-err").textContent = "";
  if (!auth) { $("l-err").textContent = "La app todavía no está conectada a Firebase."; return; }
  try { await FA.createUserWithEmailAndPassword(auth, email, pass); }
  catch (e) { $("l-err").textContent = msg(e); }
};
$("l-olvide").onclick = async () => {
  const email = $("l-email").value.trim();
  if (!email) { $("l-err").textContent = "Escribe tu correo arriba y toca otra vez."; return; }
  if (!auth) return;
  try { await FA.sendPasswordResetEmail(auth, email); $("l-err").textContent = "Te enviamos un correo para cambiar la contraseña."; }
  catch (e) { $("l-err").textContent = msg(e); }
};
$("salir").onclick = () => { $("perfilDlg").close(); if (auth) FA.signOut(auth); else location.search = ""; };

function alEntrar(user) {
  if (unsub) { unsub(); unsub = null; }
  unsubAdmin.forEach(u => u()); unsubAdmin = [];
  if (!user) { $("app").hidden = true; $("login").hidden = false; $("equipoBtn").hidden = true; return; }
  $("login").hidden = true; $("app").hidden = false;
  $("who").textContent = user.email;
  soyAdmin = (user.email || "").toLowerCase() === ADMIN;
  $("equipoBtn").hidden = !soyAdmin;
  aplicarRol();
  escucharEquipo(user);
  if (soyAdmin) panelAdmin();
  escuchar();
}

/* ---------- Niveles: admin, editores (cambian fechas) y lectores (solo ven) ---------- */
let soyAdmin = false, puedoEditar = false, miembros = [], editores = [], solicitudes = [];
function aplicarRol() {
  const yo = (auth?.currentUser?.email || "").toLowerCase();
  puedoEditar = soyAdmin || editores.includes(yo);
  $("nuevo").hidden = !puedoEditar; $("fab").hidden = !puedoEditar;
  $("who").textContent = yo;
  $("rol").textContent = soyAdmin ? "Admin" : puedoEditar ? "Editor" : "Solo ver";
}
function escucharEquipo() {
  unsubAdmin.push(FS.onSnapshot(FS.doc(db, "config", "equipo"), s => {
    const d = s.exists() ? s.data() : {};
    miembros = d.miembros || []; editores = d.editores || [];
    aplicarRol(); pintarEquipo();
  }, () => {}));
}
function panelAdmin() {
  unsubAdmin.push(FS.onSnapshot(FS.collection(db, "solicitudes"), s => {
    solicitudes = s.docs.map(d => ({ id: d.id, ...d.data() }));
    $("equipoBtn").textContent = solicitudes.length ? `Equipo y permisos (${solicitudes.length} esperando)` : "Equipo y permisos";
    $("perfil").classList.toggle("aviso", solicitudes.length > 0);
    pintarEquipo();
  }, () => {}));
}
function pintarEquipo() {
  if (!soyAdmin) return;
  const todos = [...new Set([...editores, ...miembros])].sort();
  const sol = solicitudes.filter(x => !todos.includes((x.email || "").toLowerCase()));
  $("eq-sol").innerHTML = sol.length ? sol.map(x =>
    `<div class="eqrow"><span>${esc(x.email)}</span><button class="add small" data-ok="${esc(x.id)}" data-rol="editor">Editor</button>` +
    `<button class="ghost2 small" data-ok="${esc(x.id)}" data-rol="ver">Solo ver</button><button class="del small" data-no="${esc(x.id)}">×</button></div>`).join("")
    : `<p class="empty">Nadie está esperando.</p>`;
  $("eq-miembros").innerHTML = `<div class="eqrow"><span>${esc(ADMIN)}</span><small>tú · admin</small></div>` +
    todos.map(m => { const ed = editores.includes(m);
      return `<div class="eqrow"><span>${esc(m)}</span><button class="${ed ? "add" : "ghost2"} small" data-rolde="${esc(m)}">${ed ? "Editor" : "Solo ver"}</button>` +
             `<button class="del small" data-quitar="${esc(m)}">Quitar</button></div>`; }).join("");
}
async function guardarEquipo(ver, edit) {
  $("eq-err").textContent = "";
  edit = [...new Set(edit)].sort();
  ver = [...new Set(ver)].filter(m => !edit.includes(m)).sort();
  try { await FS.setDoc(FS.doc(db, "config", "equipo"), { miembros: ver, editores: edit }); }
  catch (e) { $("eq-err").textContent = "No se pudo guardar el cambio."; }
}
const ponerRol = (m, rol) => rol === "editor"
  ? guardarEquipo(miembros.filter(x => x !== m), [...editores, m])
  : guardarEquipo([...miembros, m], editores.filter(x => x !== m));
/* ---------- Datos en vivo ---------- */
function escuchar() {
  $("status").textContent = "Cargando…";
  const timer = setTimeout(() => { $("status").textContent = "Sin conexión: lo que ves puede no estar al día."; }, 10000);
  unsub = FS.onSnapshot(col, { includeMetadataChanges: true }, s => {
    eventos = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!s.metadata.fromCache) {
      clearTimeout(timer);
      $("status").textContent = eventos.length ? "Al día · los cambios de todos salen al momento." : "Listo · añadan el primer evento.";
    }
    render();
  }, e => {
    clearTimeout(timer);
    if (e.code === "permission-denied") {
      $("nuevo").hidden = true; $("fab").hidden = true;
      $("status").textContent = "Todavía no tienes acceso. Ya le avisamos a Jeriel; cuando te apruebe, cierra y abre la app.";
      const u = auth.currentUser;
      FS.setDoc(FS.doc(db, "solicitudes", u.uid), { email: (u.email || "").toLowerCase(), fecha: FS.serverTimestamp() }).catch(() => {});
    } else $("status").textContent = "No se pudo conectar con el calendario.";
  });
}

/* ---------- Vista ---------- */
const delDia = k => eventos.filter(e => e.fecha === k).sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99"));

function render() {
  $("mes").innerHTML = `<span>${MESES[ver.getMonth()]}</span><small>${ver.getFullYear()}</small>`;
  const first = new Date(ver.getFullYear(), ver.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const t = hoy(); let h = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i); const k = key(d);
    if (i === 35 && d.getMonth() !== ver.getMonth()) break;
    const evs = delDia(k);
    const cls = ["day", d.getMonth() !== ver.getMonth() ? "out" : "", k === t ? "hoy" : "", k === sel ? "sel" : ""].join(" ");
    h += `<button class="${cls}" data-k="${k}" aria-label="${esc(largo(k))}, ${evs.length} eventos"><span class="num">${d.getDate()}</span>` +
      evs.slice(0, 3).map(e => `<span class="chip" style="--c:${color(e)}">${e.hora ? esc(hora12(e.hora)) + " " : ""}${esc(e.titulo)}</span>`).join("") +
      (evs.length > 3 ? `<span class="more">+${evs.length - 3} más</span>` : "") + `</button>`;
  }
  $("grid").innerHTML = h;
  $("diaTitulo").textContent = sel === t ? "Hoy, " + largo(sel) : largo(sel).replace(/^./, c => c.toUpperCase());
  const dl = delDia(sel);
  $("diaLista").innerHTML = dl.length ? dl.map(e => item(e)).join("") : `<p class="empty">Nada planificado este día.</p>`;
  const prox = eventos.filter(e => e.fecha >= t)
    .sort((a, b) => (a.fecha + (a.hora || "99")).localeCompare(b.fecha + (b.hora || "99"))).slice(0, 8);
  if ($("tipoDlg").open) pintarTipo();
  $("proximos").innerHTML = prox.length ? prox.map(e => item(e, true)).join("") : `<p class="empty">Todavía no hay eventos. Añadan la próxima grabación, reunión o publicación.</p>`;
}
function item(e, conFecha) {
  const det = [conFecha ? largo(e.fecha) : "", hora12(e.hora), e.lugar, e.quien].filter(Boolean).map(esc).join(" · ");
  return `<button class="ev" data-id="${esc(e.id)}"><span class="b" style="--c:${color(e)}"></span><span><b>${esc(e.titulo)}</b>` +
    `<small>${(TIPOS[e.tipo] || TIPOS.otro)[0]}${det ? " · " + det : ""}</small>${e.notas ? `<small>${esc(e.notas)}</small>` : ""}</span></button>`;
}

/* ---------- Leyenda: tocar un tipo muestra todos sus eventos ---------- */
let tipoVer = null;
function pintarTipo() {
  const [n, c] = TIPOS[tipoVer] || TIPOS.otro, t = hoy();
  const evs = eventos.filter(e => (TIPOS[e.tipo] ? e.tipo : "otro") === tipoVer)
    .sort((a, b) => (a.fecha + (a.hora || "99")).localeCompare(b.fecha + (b.hora || "99")));
  const prox = evs.filter(e => e.fecha >= t), pas = evs.filter(e => e.fecha < t).reverse();
  $("tipo-tit").innerHTML = `<i style="--c:${c}"></i>${esc(n)}`;
  $("tipo-cuenta").textContent = evs.length === 1 ? "1 evento" : evs.length + " eventos";
  $("tipo-lista").innerHTML = !evs.length ? `<p class="empty">Todavía no hay eventos de este tipo.</p>` :
    (prox.length ? `<h3>Próximos</h3>` + prox.map(e => item(e, true)).join("") : "") +
    (pas.length ? `<h3>Ya pasaron</h3><div class="pasados">` + pas.map(e => item(e, true)).join("") + `</div>` : "");
}
$("legend").addEventListener("click", ev => {
  const b = ev.target.closest("[data-tipo]"); if (!b) return;
  tipoVer = b.dataset.tipo; pintarTipo(); $("tipoDlg").showModal();
});
$("tipo-cerrar").onclick = () => $("tipoDlg").close();
$("tipoDlg").addEventListener("click", ev => {
  if (ev.target === $("tipoDlg")) { $("tipoDlg").close(); return; }
  const b = ev.target.closest(".ev"); if (!b) return;
  const e = eventos.find(x => x.id === b.dataset.id); if (e) { $("tipoDlg").close(); abrir(e); }
});

/* ---------- Notificaciones (las manda el programa de avisos en GitHub) ---------- */
const soportaAvisos = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const enIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instaladaApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const llaveU8 = b64 => { const s = atob((b64 + "=".repeat((4 - b64.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, c => c.charCodeAt(0)); };
const hashTxt = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const subId = sub => auth.currentUser.uid + "_" + hashTxt(sub.endpoint);
async function miSuscripcion() {
  try { const reg = await navigator.serviceWorker.ready; return await reg.pushManager.getSubscription(); } catch { return null; }
}
async function pintarAvisos() {
  const b = $("avisosBtn"), m = $("avisos-msg"); b.disabled = false; m.textContent = "";
  if (DEMO || !auth?.currentUser) { b.hidden = true; return; }
  b.hidden = false;
  if (!soportaAvisos()) {
    b.disabled = true; b.textContent = "Notificaciones no disponibles";
    m.textContent = enIOS && !instaladaApp() ? "En iPhone primero añade la app a la pantalla de inicio (Safari → Compartir → Agregar a pantalla de inicio) y ábrela desde ahí."
      : enIOS ? "Necesitas iOS 16.4 o más nuevo." : "Este navegador no permite notificaciones.";
    return;
  }
  if (Notification.permission === "denied") {
    b.disabled = true; b.textContent = "Notificaciones bloqueadas";
    m.textContent = "Las bloqueaste antes. Actívalas en los Ajustes del teléfono → Notificaciones → En La Brega.";
    return;
  }
  const sub = Notification.permission === "granted" ? await miSuscripcion() : null;
  b.textContent = sub ? "🔔 Notificaciones activadas · apagar" : "🔕 Activar notificaciones";
  b.dataset.on = sub ? "1" : "";
  m.textContent = sub ? "Te avisamos 1 día antes, 1 hora antes y cuando alguien añade o cambia un evento." : "";
}
$("avisosBtn").onclick = async () => {
  const b = $("avisosBtn"), m = $("avisos-msg");
  if (b.dataset.on === "1") {          // apagar
    b.disabled = true;
    const sub = await miSuscripcion();
    if (sub) { FS.deleteDoc(FS.doc(db, "suscripciones", subId(sub))).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    return pintarAvisos();
  }
  const pedido = Notification.requestPermission();   // tiene que ser lo primero del toque (iPhone)
  b.disabled = true; m.textContent = "Activando…";
  try {
    if (await pedido !== "granted") return pintarAvisos();
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llaveU8(vapidPublica) });
    const j = sub.toJSON();
    await FS.setDoc(FS.doc(db, "suscripciones", subId(sub)), {
      email: (auth.currentUser.email || "").toLowerCase(),
      endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
      creada: FS.serverTimestamp()
    });
    await pintarAvisos();
  } catch (e) {
    console.warn(e); b.disabled = false;
    m.textContent = e?.code === "permission-denied" ? "Necesitas estar en el equipo para recibir avisos." : "No se pudieron activar. Intenta otra vez.";
  }
};

/* ---------- Abrir en un día (cuando tocas una notificación) ---------- */
{
  const dia = new URLSearchParams(location.search).get("dia");
  if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) { sel = dia; const d = parse(dia); ver = new Date(d.getFullYear(), d.getMonth(), 1); history.replaceState(null, "", location.pathname); }
}

/* ---------- Crear / editar ---------- */
function abrir(e) {
  editId = e ? e.id : null;
  $("frmTitulo").textContent = e ? "Editar evento" : "Nuevo evento";
  $("f-titulo").value = e?.titulo || ""; $("f-fecha").value = e?.fecha || sel; $("f-hora").value = e?.hora || "";
  $("f-tipo").value = e?.tipo || "grabacion"; $("f-lugar").value = e?.lugar || ""; $("f-quien").value = e?.quien || ""; $("f-notas").value = e?.notas || "";
  $("f-autor").textContent = e?.editadoPor ? "Último cambio: " + e.editadoPor : "";
  $("f-borrar").hidden = !e || !puedoEditar; $("f-err").textContent = puedoEditar ? "" : "Solo puedes ver. Para cambiar fechas, pídele a Jeriel permiso de editor.";
  for (const el of $("frm").elements) if (el.id !== "f-cancel") el.disabled = !puedoEditar;
  const b = $("f-borrar"); b.dataset.ok = ""; b.textContent = "Borrar";
  $("dlg").showModal();
}

$("grid").addEventListener("click", ev => {
  const b = ev.target.closest(".day"); if (!b) return;
  if (b.dataset.k === sel && puedoEditar) { abrir(null); return; }          // segundo toque en el mismo día = nuevo evento
  sel = b.dataset.k; const d = parse(sel);
  if (d.getMonth() !== ver.getMonth()) ver = new Date(d.getFullYear(), d.getMonth(), 1);
  render();
});
document.querySelector("aside").addEventListener("click", ev => {
  const b = ev.target.closest(".ev"); if (!b) return;
  const e = eventos.find(x => x.id === b.dataset.id); if (e) abrir(e);
});
$("prev").onclick = () => { ver.setMonth(ver.getMonth() - 1); render(); };
$("next").onclick = () => { ver.setMonth(ver.getMonth() + 1); render(); };
$("hoyBtn").onclick = () => { ver = new Date(); ver.setDate(1); sel = hoy(); render(); };
$("nuevo").onclick = () => { if (puedoEditar) abrir(null); };
$("fab").onclick = () => { if (puedoEditar) abrir(null); };
$("f-cancel").onclick = () => $("dlg").close();
$("equipoBtn").onclick = () => { $("perfilDlg").close(); pintarEquipo(); $("eqDlg").showModal(); };
$("perfil").onclick = () => { pintarAvisos(); $("perfilDlg").showModal(); };
$("perfil-cerrar").onclick = () => $("perfilDlg").close();
$("perfilDlg").addEventListener("click", ev => { if (ev.target === $("perfilDlg")) $("perfilDlg").close(); });
$("eq-cerrar").onclick = () => $("eqDlg").close();
$("eqDlg").addEventListener("click", async ev => {
  const b = ev.target.closest("button"); if (!b) return;
  if (b.dataset.ok) {
    const s = solicitudes.find(x => x.id === b.dataset.ok); if (!s) return;
    await ponerRol(s.email.toLowerCase(), b.dataset.rol);
    FS.deleteDoc(FS.doc(db, "solicitudes", s.id)).catch(() => {});
  } else if (b.dataset.no) {
    FS.deleteDoc(FS.doc(db, "solicitudes", b.dataset.no)).catch(() => {});
  } else if (b.dataset.rolde) {
    const m = b.dataset.rolde; ponerRol(m, editores.includes(m) ? "ver" : "editor");
  } else if (b.dataset.quitar) {
    if (b.dataset.seguro !== "1") { b.dataset.seguro = "1"; b.textContent = "¿Seguro?"; return; }
    const m = b.dataset.quitar; guardarEquipo(miembros.filter(x => x !== m), editores.filter(x => x !== m));
  }
});$("eq-form").addEventListener("submit", ev => {
  ev.preventDefault();
  const m = $("eq-email").value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { $("eq-err").textContent = "Ese correo no es válido."; return; }
  ponerRol(m, $("eq-rol").value); $("eq-email").value = "";
});

$("frm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const data = { titulo: $("f-titulo").value.trim(), fecha: $("f-fecha").value, hora: $("f-hora").value, tipo: $("f-tipo").value,
    lugar: $("f-lugar").value.trim(), quien: $("f-quien").value.trim(), notas: $("f-notas").value.trim(),
    editadoPor: auth?.currentUser?.email || "", editado: DEMO ? null : FS.serverTimestamp() };
  if (!data.titulo || !data.fecha) { $("f-err").textContent = "Pon un título y una fecha."; return; }
  $("f-guardar").disabled = true; $("f-err").textContent = "";
  try {
    // Sin conexión, Firestore guarda el cambio y lo sube solo al volver el internet; no hace falta esperar
    if (DEMO) { const e = { ...data, editado: null }; if (editId) eventos = eventos.map(x => x.id === editId ? { ...e, id: editId } : x); else eventos.push({ ...e, id: "d" + Date.now() }); }
    const p = DEMO ? Promise.resolve() : editId ? FS.setDoc(FS.doc(col, editId), data) : FS.addDoc(col, data);
    p.catch(e => { $("status").textContent = e.code === "permission-denied" ? "No tienes permiso para editar." : "Un cambio no se pudo guardar."; });
    sel = data.fecha; const d = parse(sel); ver = new Date(d.getFullYear(), d.getMonth(), 1);
    $("dlg").close(); render();
  } finally { $("f-guardar").disabled = false; }
});
$("f-borrar").onclick = () => {
  const b = $("f-borrar");
  if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "¿Seguro? Toca otra vez"; return; }
  if (DEMO) { eventos = eventos.filter(x => x.id !== editId); render(); }
  else FS.deleteDoc(FS.doc(col, editId)).catch(() => { $("status").textContent = "No se pudo borrar."; });
  $("dlg").close();
};

render();

/* ---------- Arranque ---------- */
if (DEMO) {
  // Ejemplos solo para la vista previa; no se guardan en ningún sitio
  const k = n => { const d = new Date(); d.setDate(d.getDate() + n); return key(d); };
  eventos = [
    { id: "a", titulo: "Grabación episodio 2", fecha: k(2), hora: "18:00", tipo: "grabacion", lugar: "Estudio", quien: "Jeriel, Karyan, Ana" },
    { id: "b", titulo: "Reunión de producción", fecha: k(0), hora: "20:00", tipo: "reunion", lugar: "Zoom", quien: "Todos" },
    { id: "c", titulo: "Subir clip de Lockward", fecha: k(4), hora: "12:00", tipo: "publicacion", quien: "Isa" }
  ];
  $("cargando").hidden = true; $("login").hidden = true; $("app").hidden = false; $("who").textContent = "Vista previa (los cambios no se guardan)";
  $("status").textContent = "Vista previa con ejemplos."; render();
} else if (SIN_CONFIG) {
  $("cargando").hidden = true; $("login").hidden = false; $("l-err").textContent = "La app todavía no está conectada a Firebase.";
} else {
  arrancar();
}

/* ---------- Arranque con pantalla de carga, plan B y aviso de errores ---------- */
async function arrancar() {
  $("cargando").hidden = false;
  const lento = setTimeout(() => { $("carga-msg").textContent = "Está tardando más de lo normal…"; $("carga-retry").hidden = false; }, 12000);
  try {
    [FA, FS] = await Promise.all([import(V + "firebase-auth.js"), import(V + "firebase-firestore.js")]);
    const { initializeApp } = await import(V + "firebase-app.js");
    const app = initializeApp(firebaseConfig);
    auth = FA.getAuth(app);
    try {   // memoria en el teléfono para usarla sin internet; si el teléfono no lo permite, sigue sin ella
      db = FS.initializeFirestore(app, { localCache: FS.persistentLocalCache({ tabManager: FS.persistentSingleTabManager() }) });
    } catch (e) {
      console.warn("Sin memoria local:", e);
      db = FS.getFirestore(app);
    }
    col = FS.collection(db, "eventos");
    FA.onAuthStateChanged(auth, u => {
      clearTimeout(lento); $("cargando").hidden = true;
      try { alEntrar(u); } catch (e) { mostrarFallo(e); }
    }, e => { clearTimeout(lento); mostrarFallo(e); });
  } catch (e) {
    clearTimeout(lento); mostrarFallo(e);
  }
}
function mostrarFallo(e) {
  $("cargando").hidden = false;
  $("carga-msg").textContent = "No se pudo abrir la app. Revisa el internet y toca Reintentar.";
  $("carga-det").textContent = "Detalle: " + (e?.code || e?.name || "") + " " + (e?.message || String(e)).slice(0, 160);
  $("carga-retry").hidden = false;
}
$("carga-retry").onclick = async () => {   // borra la copia guardada de la app y vuelve a bajarla
  try { (await navigator.serviceWorker?.getRegistrations() || []).forEach(r => r.unregister()); (await caches.keys()).forEach(k => caches.delete(k)); } catch {}
  location.reload();
};
addEventListener("error", ev => { if (!$("app").hidden || !$("login").hidden) return; mostrarFallo(ev.error || ev.message); });
addEventListener("unhandledrejection", ev => { if (!$("app").hidden || !$("login").hidden) return; mostrarFallo(ev.reason); });
{
}

/* ---------- Aviso para instalarla ---------- */
{
  const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let cerrado = false; try { cerrado = localStorage.getItem("instalarCerrado") === "1"; } catch {}
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const safari = ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|GSA/.test(ua);
  const movil = ios || /Android/.test(ua);
  const mostrar = txt => { $("instalar-pasos").textContent = txt; $("instalar").hidden = false; };
  if (!instalada && !cerrado && movil) {
    if (ios && safari) mostrar("Toca Compartir (el cuadrito con la flecha) y luego “Agregar a pantalla de inicio”.");
    else if (ios) mostrar("Abre este enlace en Safari para poder ponerla en tu pantalla de inicio.");
    else mostrar("Toca los tres puntitos ⋮ y luego “Instalar app” o “Agregar a pantalla principal”.");
  }
  let pedido = null;
  addEventListener("beforeinstallprompt", e => {        // Android/Chrome: botón directo
    e.preventDefault(); pedido = e;
    if (!instalada && !cerrado) { mostrar("Instálala para abrirla como una app."); $("instalar-btn").hidden = false; }
  });
  $("instalar-btn").onclick = async () => { if (!pedido) return; pedido.prompt(); await pedido.userChoice; pedido = null; $("instalar").hidden = true; };
  $("instalar-x").onclick = () => { $("instalar").hidden = true; try { localStorage.setItem("instalarCerrado", "1"); } catch {} };
  addEventListener("appinstalled", () => { $("instalar").hidden = true; });
}

/* ---------- App instalable ---------- */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
