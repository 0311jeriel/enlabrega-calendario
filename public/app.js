// En La Brega · Calendario del equipo
// Firebase (Auth con correo y contraseña + Firestore). La configuración está en config.js
import { firebaseConfig, vapidPublica } from "./config.js";
const V = "https://www.gstatic.com/firebasejs/11.0.2/";
const DEMO = new URLSearchParams(location.search).has("demo");   // vista previa sin Firebase
const SIN_CONFIG = !firebaseConfig.apiKey || firebaseConfig.apiKey === "PENDIENTE";
let auth = null, col = null, db = null, FA = null, FS = null;
const ADMIN = "0311jerielm@gmail.com";   // solo esta cuenta maneja los permisos
const VERSION = 33;                        // súbela junto con CACHE en sw.js en cada cambio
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
$("f-tipos").innerHTML = Object.entries(TIPOS).map(([k, [n, c]]) => `<button type="button" role="radio" data-t="${k}" style="--c:${c}">${n}</button>`).join("");
const ponerTipo = t => { $("f-tipo").value = t; for (const b of $("f-tipos").children) { const on = b.dataset.t === t; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); } };
$("f-tipos").addEventListener("click", ev => { const b = ev.target.closest("[data-t]"); if (b && !b.disabled) ponerTipo(b.dataset.t); });

/* ---------- Ayudas de fechas y texto ---------- */
const EQUIPO_NOMBRES = ["Jeriel", "Karyan", "Ana", "Isa", "Victor", "Todos"];
const diasHasta = k => Math.round((parse(k) - parse(hoy())) / 864e5);
const cuanto = k => { const n = diasHasta(k); return n === 0 ? "Hoy" : n === 1 ? "Mañana" : n === -1 ? "Ayer" : n > 1 ? `en ${n} días` : `hace ${-n} días`; };
const rango = e => e.hora ? hora12(e.hora) + (e.fin ? " – " + hora12(e.fin) : "") : "";
const conEnlaces = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u.length > 40 ? u.slice(0, 38) + "…" : u}</a>`);
const ordenar = (a, b) => (a.fecha + (a.hora || "99")).localeCompare(b.fecha + (b.hora || "99"));
const vibrar = ms => { try { navigator.vibrate?.(ms); } catch {} };

// Saludo con el nombre (lo saca del correo si contiene un nombre del equipo) y lo que hay hoy
function saludo() {
  const correo = (auth?.currentUser?.email || "").toLowerCase();
  const nombre = EQUIPO_NOMBRES.find(n => n !== "Todos" && correo.includes(n.toLowerCase())) || "";
  const h = new Date().getHours(), parte = h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
  const n = delDia(hoy()).length;
  return `${parte}${nombre ? ", " + nombre : ""} · ${n ? (n === 1 ? "1 evento hoy" : n + " eventos hoy") : "nada para hoy"}`;
}

/* ---------- Feriados de Puerto Rico ---------- */
const nDia = (y, m, wd, n) => { const d = new Date(y, m, 1); d.setDate(1 + ((wd - d.getDay() + 7) % 7) + (n - 1) * 7); return key(d); };   // n-ésimo día de la semana del mes
const ultimoDia = (y, m, wd) => { const d = new Date(y, m + 1, 0); d.setDate(d.getDate() - ((d.getDay() - wd + 7) % 7)); return key(d); };
const pascua = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
  h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
  mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mes - 1, dia); };
const feriadosCache = {};
function feriadosDe(y) {
  if (feriadosCache[y]) return feriadosCache[y];
  const f = (m, d) => `${y}-${pad(m)}-${pad(d)}`, vs = pascua(y); vs.setDate(vs.getDate() - 2);
  return feriadosCache[y] = {
    [f(1, 1)]: "Año Nuevo", [f(1, 6)]: "Día de Reyes", [nDia(y, 0, 1, 3)]: "Natalicio de Martin Luther King",
    [nDia(y, 1, 1, 3)]: "Día de los Presidentes", [f(3, 22)]: "Abolición de la Esclavitud", [key(vs)]: "Viernes Santo",
    [ultimoDia(y, 4, 1)]: "Día de la Recordación", [f(7, 4)]: "Independencia de EE. UU.", [f(7, 25)]: "Día de la Constitución",
    [nDia(y, 8, 1, 1)]: "Día del Trabajo", [nDia(y, 9, 1, 2)]: "Día de la Raza", [f(11, 11)]: "Día del Veterano",
    [f(11, 19)]: "Descubrimiento de Puerto Rico", [nDia(y, 10, 4, 4)]: "Acción de Gracias", [f(12, 25)]: "Navidad"
  };
}
const feriado = k => feriadosDe(+k.slice(0, 4))[k] || "";

/* ---------- Mensajito abajo (con Deshacer) ---------- */
let toastTimer = null;
function toast(txt, accion, fn) {
  $("toast-txt").textContent = txt;
  const b = $("toast-btn"); b.hidden = !accion; b.textContent = accion || ""; b.onclick = () => { $("toast").hidden = true; fn?.(); };
  $("toast").hidden = false; $("toast").classList.remove("sale"); void $("toast").offsetWidth; $("toast").classList.add("sale");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, accion ? 6000 : 2500);
}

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
$("l-ojo").onclick = () => { const p = $("l-pass"), ver = p.type === "password"; p.type = ver ? "text" : "password"; $("l-ojo").classList.toggle("on", ver); $("l-ojo").setAttribute("aria-label", ver ? "Esconder contraseña" : "Ver contraseña"); };
$("salir").onclick = () => { $("perfilDlg").close(); if (auth) FA.signOut(auth); else location.search = ""; };

function alEntrar(user) {
  if (unsub) { unsub(); unsub = null; }
  unsubAdmin.forEach(u => u()); unsubAdmin = [];
  if (!user) { $("app").hidden = true; $("login").hidden = false; $("equipoBtn").hidden = true; $("mensajeBtn").hidden = true; return; }
  $("login").hidden = true; $("app").hidden = false;
  $("who").textContent = user.email;
  soyAdmin = (user.email || "").toLowerCase() === ADMIN;
  $("equipoBtn").hidden = !soyAdmin; $("mensajeBtn").hidden = !soyAdmin;
  aplicarRol();
  escucharEquipo(user);
  escucharMensajes();
  escucharChat();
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
      $("status").textContent = eventos.length ? saludo() : "Listo · añadan el primer evento.";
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
  $("mes").innerHTML = vista === "agenda" ? `<span>Agenda</span><small>LO QUE VIENE</small>` : vista === "chat" ? `<span>Chat</span><small>DEL EQUIPO</small>`
    : `<span>${MESES[ver.getMonth()]}</span><small>${ver.getFullYear()}</small>`;
  document.body.classList.toggle("en-agenda", vista === "agenda" || vista === "chat");
  const first = new Date(ver.getFullYear(), ver.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const t = hoy(); let h = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i); const k = key(d);
    if (i === 35 && d.getMonth() !== ver.getMonth()) break;
    const evs = delDia(k);
    const fer = feriado(k);
    const cls = ["day", d.getMonth() !== ver.getMonth() ? "out" : "", k === t ? "hoy" : "", k === sel ? "sel" : "", k < t ? "past" : "", fer ? "fer" : ""].join(" ");
    h += `<button class="${cls}" data-k="${k}" aria-label="${esc(largo(k))}${fer ? ", feriado: " + esc(fer) : ""}, ${evs.length} eventos"${fer ? ` title="${esc(fer)}"` : ""}><span class="num">${d.getDate()}</span>` +
      (fer ? `<span class="fer-txt">${esc(fer)}</span>` : "") +
      evs.slice(0, 3).map(e => `<span class="chip" style="--c:${color(e)}">${e.hora ? esc(hora12(e.hora)) + " " : ""}${esc(e.titulo)}</span>`).join("") +
      (evs.length > 3 ? `<span class="more">+${evs.length - 3} más</span>` : "") + `</button>`;
  }
  $("grid").innerHTML = h;
  $("diaTitulo").textContent = sel === t ? "Hoy, " + largo(sel) : largo(sel).replace(/^./, c => c.toUpperCase());
  const dl = delDia(sel);
  const ferSel = feriado(sel);
  $("diaLista").innerHTML = (ferSel ? `<p class="fer-dia">🇵🇷 Feriado: ${esc(ferSel)}</p>` : "") + (dl.length ? dl.map(e => item(e)).join("")
    : `<p class="empty">Nada planificado este día.${puedoEditar ? " Toca el día otra vez o el botón + para añadir algo." : ""}</p>`);
  const prox = eventos.filter(e => e.fecha >= t).sort(ordenar).slice(0, 8);
  if ($("tipoDlg").open) pintarTipo();
  $("proximos").innerHTML = prox.length ? prox.map(e => item(e, true, true)).join("") : `<p class="empty">Todavía no hay eventos. Añadan la próxima grabación, reunión o publicación.</p>`;
  if (vista === "agenda") pintarAgenda();
  if ($("verDlg").open && verId) { const e = eventos.find(x => x.id === verId); if (e) pintarVer(e); else $("verDlg").close(); }
  // Sugerencias para el formulario (lugares y personas que ya se han usado)
  const lugares = [...new Set(eventos.map(e => e.lugar).filter(Boolean))].sort();
  $("dl-lugar").innerHTML = lugares.map(l => `<option value="${esc(l)}">`).join("");
  const nombres = [...new Set([...EQUIPO_NOMBRES, ...eventos.flatMap(e => (e.quien || "").split(",").map(s => s.trim())).filter(Boolean)])];
  $("dl-quien").innerHTML = nombres.map(n => `<option value="${esc(n)}">`).join("");
  // Número de eventos de hoy en el icono de la app (Android y computadoras que lo permiten)
  try { const n = delDia(t).length; n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.(); } catch {}
}
function item(e, conFecha, conCuenta) {
  const det = [conFecha ? largo(e.fecha) : "", rango(e), e.lugar, e.quien].filter(Boolean).map(esc).join(" · ");
  const pill = conCuenta ? `<em class="cuenta${diasHasta(e.fecha) <= 1 ? " pronto" : ""}">${cuanto(e.fecha)}</em>` : "";
  const ts = e.tareas || [], hechas = ts.filter(x => x.ok).length;
  const prog = ts.length ? `<em class="cuenta tareas${hechas === ts.length ? " listo" : ""}">✓ ${hechas}/${ts.length}</em>` : "";
  return `<button class="ev" data-id="${esc(e.id)}"><span class="b" style="--c:${color(e)}"></span><span><b>${esc(e.titulo)}${pill}${prog}</b>` +
    `<small>${(TIPOS[e.tipo] || TIPOS.otro)[0]}${det ? " · " + det : ""}</small>${e.notas ? `<small class="nota">${esc(e.notas)}</small>` : ""}</span></button>`;
}

/* ---------- Vista Agenda (lista con buscador) ---------- */
let vista = "mes", conPasados = false;
function ponerVista(v) {
  vista = v;
  for (const [id, n] of [["vMes", "mes"], ["vAgenda", "agenda"], ["vChat", "chat"]]) { $(id).classList.toggle("on", v === n); $(id).setAttribute("aria-selected", v === n); }
  $("calBox").hidden = v !== "mes"; $("agendaBox").hidden = v !== "agenda"; $("chatBox").hidden = v !== "chat"; $("vistaHint").hidden = v !== "mes";
  document.body.classList.toggle("en-chat", v === "chat");
  if (v === "chat") { scrollTo(0, 0); marcarChatLeido(); pintarChat(true); }
  try { localStorage.setItem("vista", v); } catch {}
  render();
  if (v === "chat") { ajustarChat(); pintarChat(true); }
}
// El chat ocupa justo lo que queda de pantalla, para que la caja de escribir siempre se vea sin bajar
let sabProbe;
function ajustarChat() {
  if (vista !== "chat") return;
  const l = $("chatLista"), box = $("chatBox");
  if (!sabProbe) { sabProbe = document.createElement("div"); sabProbe.className = "sab-probe"; sabProbe.style.cssText = "position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)"; document.body.append(sabProbe); }
  const sab = parseFloat(getComputedStyle(sabProbe).paddingBottom) || 0;
  const arriba = l.getBoundingClientRect().top + scrollY, debajo = box.getBoundingClientRect().bottom - l.getBoundingClientRect().bottom;
  l.style.height = Math.max(240, Math.round(innerHeight - arriba - debajo - 14 - sab)) + "px";
}
addEventListener("resize", () => ajustarChat());
const sinAcentos = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function pintarAgenda() {
  const q = sinAcentos($("buscar").value.trim()), t = hoy();
  let evs = eventos.filter(e => conPasados || q || e.fecha >= t);
  if (q) evs = evs.filter(e => sinAcentos([e.titulo, e.lugar, e.quien, e.notas, (TIPOS[e.tipo] || TIPOS.otro)[0]].join(" ")).includes(q));
  evs.sort(ordenar);
  if (!evs.length) { $("agendaLista").innerHTML = `<p class="empty">${q ? "No hay eventos que coincidan." : "No hay eventos próximos."}</p>`; return; }
  let h = "", ultimo = "";
  for (const e of evs) {
    if (e.fecha !== ultimo) {
      ultimo = e.fecha;
      h += `<h3 class="ag-dia${e.fecha === t ? " hoy" : ""}${e.fecha < t ? " pasado" : ""}"><span>${esc(largo(e.fecha).replace(/^./, c => c.toUpperCase()))}</span><em>${cuanto(e.fecha)}</em></h3>`;
    }
    h += item(e);
  }
  $("agendaLista").innerHTML = h;
  $("verPasados").textContent = conPasados ? "Esconder los que ya pasaron" : "Ver eventos que ya pasaron";
}
$("vMes").onclick = () => ponerVista("mes");
$("vAgenda").onclick = () => ponerVista("agenda");
$("vChat").onclick = () => ponerVista("chat");
$("buscar").addEventListener("input", pintarAgenda);
$("verPasados").onclick = () => { conPasados = !conPasados; pintarAgenda(); };
$("agendaLista").addEventListener("click", ev => {
  const b = ev.target.closest(".ev"); if (!b) return;
  const e = eventos.find(x => x.id === b.dataset.id); if (e) verEvento(e);
});
try { if (localStorage.getItem("vista") === "agenda") ponerVista("agenda"); } catch {}

/* ---------- Ficha del evento ---------- */
let verId = null;
function pintarVer(e) {
  const [n, c] = TIPOS[e.tipo] || TIPOS.otro;
  $("v-tipo").innerHTML = `<i style="--c:${c}"></i>${esc(n)}`;
  $("v-titulo").textContent = e.titulo;
  $("v-cuando").innerHTML = `${esc(largo(e.fecha).replace(/^./, x => x.toUpperCase()))}${e.hora ? " · " + esc(rango(e)) : ""} <em class="cuenta${diasHasta(e.fecha) <= 1 && diasHasta(e.fecha) >= 0 ? " pronto" : ""}">${cuanto(e.fecha)}</em>`;
  const fila = (ico, txt) => txt ? `<div class="fila"><span>${ico}</span><p>${txt}</p></div>` : "";
  const personas = (e.quien || "").split(/,| y /).map(s => s.trim()).filter(Boolean);
  const burbujas = personas.length ? `<span class="caras">${personas.map(p => `<span class="cara" style="--h:${[...p.toLowerCase()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) * 47 % 360}"><b>${esc(p.slice(0, 2).toUpperCase())}</b>${esc(p)}</span>`).join("")}</span>` : "";
  $("v-filas").innerHTML = fila("📍", e.lugar ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.lugar)}" target="_blank" rel="noopener noreferrer">${esc(e.lugar)}</a>` : "") +
    fila("👥", burbujas) + fila("📝", e.notas ? conEnlaces(e.notas).replace(/\n/g, "<br>") : "");
  $("v-autor").textContent = e.editadoPor ? "Último cambio: " + e.editadoPor.split("@")[0] : "";
  $("v-editar").hidden = !puedoEditar; $("v-dup").hidden = !puedoEditar;
  pintarTareas(e);
}
// Pendientes del evento (lista para marcar)
function pintarTareas(e) {
  const ts = e.tareas || [], hechas = ts.filter(x => x.ok).length;
  if (!ts.length && !puedoEditar) { $("v-tareas").innerHTML = ""; return; }
  const enfocado = document.activeElement?.id === "v-tareaTxt", borrador = $("v-tareaTxt")?.value || "";
  $("v-tareas").innerHTML = `<h3>Pendientes${ts.length ? ` <em class="cuenta tareas${hechas === ts.length ? " listo" : ""}">✓ ${hechas}/${ts.length}</em>` : ""}</h3>` +
    (ts.length ? `<div class="barra"><i style="width:${Math.round(hechas / ts.length * 100)}%"></i></div>` : "") +
    ts.map((x, i) => `<label class="tarea${x.ok ? " ok" : ""}"><input type="checkbox" data-i="${i}"${x.ok ? " checked" : ""}${puedoEditar ? "" : " disabled"}><span>${esc(x.t)}</span>` +
      (puedoEditar ? `<button type="button" class="tarea-x" data-x="${i}" aria-label="Quitar pendiente">×</button>` : "") + `</label>`).join("") +
    (puedoEditar ? `<form class="tarea-add" id="v-tareaFrm"><input id="v-tareaTxt" maxlength="80" placeholder="Añadir pendiente (ej. llevar micrófonos)" autocomplete="off" enterkeyhint="done"><button class="add small" type="submit" aria-label="Añadir">+</button></form>` : "");
  if (borrador) $("v-tareaTxt").value = borrador;
  if (enfocado) $("v-tareaTxt").focus();
}
function guardarTareas(ts) {
  const e = eventoVer(); if (!e) return;
  if (DEMO) { e.tareas = ts; render(); return; }
  e.tareas = ts; pintarVer(e);   // se ve al momento; Firebase lo confirma después
  FS.updateDoc(FS.doc(col, e.id), { tareas: ts }).catch(() => toast("⚠️ No se pudo guardar el pendiente"));
}
$("v-tareas").addEventListener("change", ev => {
  const i = ev.target.dataset?.i; if (i === undefined) return;
  const ts = (eventoVer()?.tareas || []).map((x, n) => n === +i ? { ...x, ok: ev.target.checked } : x);
  if (ev.target.checked) vibrar(8);
  guardarTareas(ts);
});
$("v-tareas").addEventListener("click", ev => {
  const x = ev.target.closest("[data-x]"); if (!x) return; ev.preventDefault();
  guardarTareas((eventoVer()?.tareas || []).filter((_, n) => n !== +x.dataset.x));
});
$("v-tareas").addEventListener("submit", ev => {
  ev.preventDefault();
  const t = $("v-tareaTxt").value.trim(); if (!t) return;
  const ts = [...(eventoVer()?.tareas || []), { t, ok: false }].slice(0, 40);
  $("v-tareaTxt").value = ""; guardarTareas(ts); $("v-tareaTxt")?.focus();
});
function verEvento(e) { verId = e.id; asistencia = []; comentarios = []; $("v-comTxt").value = ""; pintarVer(e); escucharAsistencia(e.id); escucharComentarios(e.id); $("verDlg").showModal(); }

/* ---------- ¿Vas? (asistencia de cada persona) ---------- */
let asistencia = [], unsubAsis = null;
const nombreDe = correo => { const c = (correo || "").toLowerCase(); return EQUIPO_NOMBRES.find(n => n !== "Todos" && c.includes(n.toLowerCase())) || c.split("@")[0]; };
function escucharAsistencia(id) {
  unsubAsis?.(); unsubAsis = null;
  if (DEMO) { asistencia = demoAsis[id] || []; pintarAsistencia(); return; }
  unsubAsis = FS.onSnapshot(FS.collection(db, "eventos", id, "asistencia"), s => {
    asistencia = s.docs.map(d => ({ uid: d.id, ...d.data() })); pintarAsistencia();
  }, () => { $("v-asis").hidden = true; });
}
const demoAsis = { a: [{ uid: "k", email: "karyan@demo", va: true }, { uid: "n", email: "ana@demo", va: false }] };
function pintarAsistencia() {
  const e = eventoVer(); if (!e) return;
  const yo = DEMO ? "demo" : auth?.currentUser?.uid, mia = asistencia.find(x => x.uid === yo);
  $("v-asis").hidden = diasHasta(e.fecha) < 0 && !asistencia.length;   // eventos pasados sin respuestas: no se muestra
  $("v-voy").classList.toggle("on", mia?.va === true); $("v-novoy").classList.toggle("on", mia?.va === false);
  const si = asistencia.filter(x => x.va), no = asistencia.filter(x => !x.va);
  $("v-asisLista").innerHTML =
    (si.length ? `<p><b class="si">Van (${si.length}):</b> ${si.map(x => esc(nombreDe(x.email))).join(", ")}</p>` : "") +
    (no.length ? `<p><b class="no">No pueden (${no.length}):</b> ${no.map(x => esc(nombreDe(x.email))).join(", ")}</p>` : "") +
    (!asistencia.length ? `<p class="empty">Nadie ha respondido todavía.</p>` : "");
}
async function responder(va) {
  const e = eventoVer(); if (!e) return;
  const yo = DEMO ? "demo" : auth.currentUser.uid, mia = asistencia.find(x => x.uid === yo);
  vibrar(10);
  if (DEMO) { const l = (demoAsis[e.id] ||= []); const i = l.findIndex(x => x.uid === yo); if (mia?.va === va) l.splice(i, 1); else if (i >= 0) l[i].va = va; else l.push({ uid: yo, email: "jeriel@demo", va }); asistencia = l; pintarAsistencia(); return; }
  const ref = FS.doc(db, "eventos", e.id, "asistencia", yo);
  try {
    if (mia?.va === va) await FS.deleteDoc(ref);      // tocar otra vez la misma respuesta la quita
    else await FS.setDoc(ref, { email: (auth.currentUser.email || "").toLowerCase(), va, cuando: FS.serverTimestamp() });
  } catch { toast("⚠️ No se pudo guardar tu respuesta"); }
}
$("v-voy").onclick = () => responder(true);
$("v-novoy").onclick = () => responder(false);
$("verDlg").addEventListener("close", () => { unsubAsis?.(); unsubAsis = null; unsubCom?.(); unsubCom = null; });

/* ---------- Comentarios del evento ---------- */
let comentarios = [], unsubCom = null;
const demoCom = { a: [{ id: "c1", email: "karyan@demo", texto: "Yo llevo el trípode 🎥", creado: new Date(Date.now() - 36e5) }] };
const haceCuanto = d => { if (!d) return "ahora"; const s = (Date.now() - d) / 1000; return s < 60 ? "ahora" : s < 3600 ? `hace ${Math.floor(s / 60)} min` : s < 86400 ? `hace ${Math.floor(s / 3600)} h` : `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`; };
function escucharComentarios(id) {
  unsubCom?.(); unsubCom = null;
  if (DEMO) { comentarios = demoCom[id] || []; pintarComentarios(); return; }
  unsubCom = FS.onSnapshot(FS.query(FS.collection(db, "eventos", id, "comentarios"), FS.orderBy("creado")), s => {
    comentarios = s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }), creado: d.data({ serverTimestamps: "estimate" }).creado?.toDate?.() }));
    pintarComentarios();
  }, () => { $("v-coms").hidden = true; });
}
function pintarComentarios() {
  $("v-coms").hidden = false;
  const yo = (DEMO ? "jeriel@demo" : auth?.currentUser?.email || "").toLowerCase();
  $("v-comLista").innerHTML = comentarios.length ? comentarios.map(c => {
    const mio = (c.email || "").toLowerCase() === yo;
    return `<div class="com${mio ? " mio" : ""}"><div class="com-cab"><b>${esc(nombreDe(c.email))}</b><small>${haceCuanto(c.creado)}</small>` +
      (mio || soyAdmin ? `<button type="button" class="tarea-x" data-com="${esc(c.id)}" aria-label="Borrar comentario">×</button>` : "") +
      `</div><p>${conEnlaces(c.texto)}</p></div>`; }).join("") : `<p class="empty">Sin comentarios. ¿Algo que el equipo deba saber?</p>`;
}
$("v-comFrm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const texto = $("v-comTxt").value.trim(), e = eventoVer(); if (!texto || !e) return;
  $("v-comTxt").value = "";
  if (DEMO) { (demoCom[e.id] ||= []).push({ id: "c" + Date.now(), email: "jeriel@demo", texto, creado: new Date() }); comentarios = demoCom[e.id]; pintarComentarios(); return; }
  try { await FS.addDoc(FS.collection(db, "eventos", e.id, "comentarios"), { email: (auth.currentUser.email || "").toLowerCase(), texto: texto.slice(0, 300), creado: FS.serverTimestamp() }); dispararAvisos(); }
  catch { $("v-comTxt").value = texto; toast("⚠️ No se pudo enviar el comentario"); }
});
$("v-comLista").addEventListener("click", ev => {
  const b = ev.target.closest("[data-com]"); if (!b) return;
  const e = eventoVer(); if (!e) return;
  if (DEMO) { demoCom[e.id] = (demoCom[e.id] || []).filter(c => c.id !== b.dataset.com); comentarios = demoCom[e.id]; pintarComentarios(); return; }
  FS.deleteDoc(FS.doc(db, "eventos", e.id, "comentarios", b.dataset.com)).catch(() => toast("⚠️ No se pudo borrar"));
});
const eventoVer = () => eventos.find(x => x.id === verId);
$("v-cerrar").onclick = () => $("verDlg").close();
$("verDlg").addEventListener("click", ev => { if (ev.target === $("verDlg")) $("verDlg").close(); });
$("v-editar").onclick = () => { const e = eventoVer(); $("verDlg").close(); if (e) abrir(e); };
$("v-dup").onclick = () => { const e = eventoVer(); $("verDlg").close(); if (e) abrir({ ...e, id: null }, true); };
$("v-compartir").onclick = async () => {
  const e = eventoVer(); if (!e) return;
  const txt = `${e.titulo}\n${largo(e.fecha).replace(/^./, x => x.toUpperCase())}${e.hora ? " · " + rango(e) : ""}${e.lugar ? "\n📍 " + e.lugar : ""}${e.quien ? "\n👥 " + e.quien : ""}`;
  const url = `${location.origin}${location.pathname}?dia=${e.fecha}`;
  try { if (navigator.share) { await navigator.share({ title: e.titulo, text: txt, url }); return; } } catch (err) { if (err?.name === "AbortError") return; }
  open("https://wa.me/?text=" + encodeURIComponent(txt + "\n" + url), "_blank", "noopener");
};
// Añadir al calendario del teléfono: Google Calendar (Android/computadora) o archivo .ics (iPhone/Outlook)
const utc = (f, h) => new Date(`${f}T${h || "00:00"}:00-04:00`).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const finDe = e => e.fin && e.fin > e.hora ? e.fin : (() => { const [H, M] = e.hora.split(":").map(Number); return pad(Math.min(H + 1, 23)) + ":" + pad(H + 1 > 23 ? 59 : M); })();
const sigDia = f => { const d = parse(f); d.setDate(d.getDate() + 1); return key(d).replace(/-/g, ""); };
function enlaceGoogle(e) {
  const fechas = e.hora ? `${utc(e.fecha, e.hora)}/${utc(e.fecha, finDe(e))}` : `${e.fecha.replace(/-/g, "")}/${sigDia(e.fecha)}`;
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.titulo, dates: fechas, location: e.lugar || "",
    details: [(TIPOS[e.tipo] || TIPOS.otro)[0], e.quien ? "Van: " + e.quien : "", e.notas || "", "Calendario En La Brega"].filter(Boolean).join("\n") });
  return "https://calendar.google.com/calendar/render?" + p;
}
function bajarICS(e) {
  const l = s => String(s || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const cuando = e.hora ? `DTSTART:${utc(e.fecha, e.hora)}\r\nDTEND:${utc(e.fecha, finDe(e))}` : `DTSTART;VALUE=DATE:${e.fecha.replace(/-/g, "")}\r\nDTEND;VALUE=DATE:${sigDia(e.fecha)}`;
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//En La Brega//Calendario//ES", "BEGIN:VEVENT",
    `UID:${e.id}@enlabrega-calendario`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`, cuando,
    `SUMMARY:${l(e.titulo)}`, e.lugar ? `LOCATION:${l(e.lugar)}` : "", `DESCRIPTION:${l([(TIPOS[e.tipo] || TIPOS.otro)[0], e.quien ? "Van: " + e.quien : "", e.notas].filter(Boolean).join("\n"))}`,
    "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", `DESCRIPTION:${l(e.titulo)}`, "END:VALARM",
    "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${l(e.titulo)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = (e.titulo.replace(/[^\w\sáéíóúñ-]/gi, "").trim() || "evento") + ".ics";
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
$("v-cal").onclick = () => { const e = eventoVer(); if (!e) return; if (enIOS) bajarICS(e); else open(enlaceGoogle(e), "_blank", "noopener"); };
$("v-ics").onclick = () => { const e = eventoVer(); if (e) bajarICS(e); };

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
  const e = eventos.find(x => x.id === b.dataset.id); if (e) { $("tipoDlg").close(); verEvento(e); }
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
  if (new URLSearchParams(location.search).has("chat")) { history.replaceState(null, "", location.pathname); setTimeout(() => ponerVista("chat"), 0); }
  const dia = new URLSearchParams(location.search).get("dia");
  if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) { sel = dia; const d = parse(dia); ver = new Date(d.getFullYear(), d.getMonth(), 1); history.replaceState(null, "", location.pathname); }
}

/* ---------- Crear / editar ---------- */
let formTareas = null;
function abrir(e, duplicando) {
  editId = e?.id || null;
  formTareas = e?.tareas?.length ? (duplicando ? e.tareas.map(x => ({ t: x.t, ok: false })) : e.tareas) : null;
  $("frmTitulo").textContent = editId ? "Editar evento" : duplicando ? "Duplicar evento" : "Nuevo evento";
  $("f-titulo").value = e?.titulo || ""; $("f-fecha").value = e?.fecha || sel; $("f-hora").value = e?.hora || ""; $("f-fin").value = e?.fin || "";
  ponerTipo(e?.tipo || "grabacion"); $("f-lugar").value = e?.lugar || ""; $("f-quien").value = e?.quien || ""; $("f-notas").value = e?.notas || "";
  $("f-rep").value = ""; $("f-vecesLbl").hidden = true; $("f-repRow").hidden = !!editId;
  $("f-autor").textContent = editId && e?.editadoPor ? "Último cambio: " + e.editadoPor : "";
  $("f-borrar").hidden = !editId || !puedoEditar; $("f-err").textContent = puedoEditar ? "" : "Solo puedes ver. Para cambiar fechas, pídele a Jeriel permiso de editor.";
  for (const el of $("frm").elements) if (el.id !== "f-cancel") el.disabled = !puedoEditar;
  for (const b of $("f-tipos").children) b.disabled = !puedoEditar;
  const b = $("f-borrar"); b.dataset.ok = ""; b.textContent = "Borrar";
  revisarChoque();
  $("dlg").showModal();
  if (!editId && !duplicando && matchMedia("(min-width: 601px)").matches) $("f-titulo").focus();
}
// Aviso si choca con otro evento a la misma hora
function revisarChoque() {
  const f = $("f-fecha").value, h = $("f-hora").value, fin = $("f-fin").value || h;
  const choca = h && eventos.filter(x => x.id !== editId && x.fecha === f && x.hora).find(x => {
    const xf = x.fin || x.hora; return h <= xf && x.hora <= fin; });
  $("f-choque").hidden = !choca;
  if (choca) $("f-choque").textContent = `⚠️ Choca con “${choca.titulo}” (${rango(choca)}).`;
  $("f-fin").setCustomValidity($("f-fin").value && h && $("f-fin").value <= h ? "La hora de fin tiene que ser después del comienzo." : "");
}
["f-fecha", "f-hora", "f-fin"].forEach(id => $(id).addEventListener("input", revisarChoque));
$("f-rep").addEventListener("change", () => { $("f-vecesLbl").hidden = !$("f-rep").value; });

$("grid").addEventListener("click", ev => {
  const b = ev.target.closest(".day"); if (!b) return;
  if (b.dataset.k === sel && puedoEditar) { abrir(null); return; }          // segundo toque en el mismo día = nuevo evento
  sel = b.dataset.k; const d = parse(sel);
  if (d.getMonth() !== ver.getMonth()) ver = new Date(d.getFullYear(), d.getMonth(), 1);
  render();
});
document.querySelector("aside").addEventListener("click", ev => {
  const b = ev.target.closest(".ev"); if (!b) return;
  const e = eventos.find(x => x.id === b.dataset.id); if (e) verEvento(e);
});
function cambiarMes(n) {
  ver.setMonth(ver.getMonth() + n);
  const g = $("grid"); g.classList.remove("izq", "der"); void g.offsetWidth; g.classList.add(n > 0 ? "der" : "izq");
  render();
}
$("prev").onclick = () => cambiarMes(-1);
$("next").onclick = () => cambiarMes(1);
// Deslizar el calendario con el dedo para cambiar de mes
{
  let x0 = null, y0 = 0;
  $("calBox").addEventListener("touchstart", ev => { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; }, { passive: true });
  $("calBox").addEventListener("touchend", ev => {
    if (x0 === null) return;
    const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 50) { cambiarMes(dx < 0 ? 1 : -1); try { localStorage.setItem("deslizo", "1"); } catch {} $("vistaHint").classList.add("visto"); }
  }, { passive: true });
  try { if (localStorage.getItem("deslizo") === "1") $("vistaHint").classList.add("visto"); } catch {}
}
// Atajos en la computadora: ← → meses, H hoy, N nuevo, A agenda, M mes, / buscar
addEventListener("keydown", ev => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector("dialog[open]") || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || $("app").hidden) return;
  const k = ev.key.toLowerCase();
  if (k === "arrowleft") cambiarMes(-1);
  else if (k === "arrowright") cambiarMes(1);
  else if (k === "h") $("hoyBtn").click();
  else if (k === "n" && puedoEditar) abrir(null);
  else if (k === "a") ponerVista("agenda");
  else if (k === "m") ponerVista("mes");
  else if (k === "/") { ev.preventDefault(); ponerVista("agenda"); $("buscar").focus(); }
  else return;
});
// Aviso cuando no hay internet
const estadoRed = () => document.body.classList.toggle("offline", !navigator.onLine);
addEventListener("online", () => { estadoRed(); toast("Conexión de vuelta ✓"); });
addEventListener("offline", () => { estadoRed(); toast("Sin internet · los cambios se guardan y suben solos al volver"); });
estadoRed();
$("hoyBtn").onclick = () => { ver = new Date(); ver.setDate(1); sel = hoy(); render(); };
$("nuevo").onclick = () => { if (puedoEditar) abrir(null); };
$("fab").onclick = () => { if (puedoEditar) abrir(null); };
$("f-cancel").onclick = () => $("dlg").close();
/* ---------- Mensaje al equipo: solo el admin lo manda; a todos les llega como notificación y sale arriba en la app ---------- */
const REPO_GH = "0311jeriel/enlabrega-calendario";
let tokenGH = "", mensajesEq = [];
function escucharMensajes() {
  unsubAdmin.push(FS.onSnapshot(FS.query(FS.collection(db, "mensajes"), FS.orderBy("creado", "desc"), FS.limit(10)), s => {
    mensajesEq = s.docs.map(d => { const x = d.data({ serverTimestamps: "estimate" }); return { id: d.id, ...x, creado: x.creado?.toDate?.() }; });
    pintarAnuncio(); pintarMensajes();
  }, () => {}));
  // La llave para arrancar los avisos al momento la ve todo el equipo (solo sirve para eso); solo el admin la cambia
  unsubAdmin.push(FS.onSnapshot(FS.doc(db, "config", "disparador"), s => {
    tokenGH = s.exists() ? (s.data().token || "") : ""; pintarRapido();
  }, () => {}));
}
const leerVisto = () => { try { return localStorage.getItem("anuncioVisto") || ""; } catch { return ""; } };
function pintarAnuncio() {
  const m = mensajesEq[0];
  const reciente = m && (!m.creado || Date.now() - m.creado < 3 * 24 * 3600e3);
  $("anuncio").hidden = !reciente || leerVisto() === m.id;
  if (reciente) { $("anuncio-de").textContent = `${nombreDe(m.de)} · ${haceCuanto(m.creado)}`; $("anuncio-txt").textContent = m.texto; }
}
$("anuncio-x").onclick = () => { try { localStorage.setItem("anuncioVisto", mensajesEq[0]?.id || ""); } catch {} $("anuncio").hidden = true; };
function pintarMensajes() {
  if (!soyAdmin) return;
  $("msg-lista").innerHTML = mensajesEq.length ? mensajesEq.map(m => `<div class="msg-item"><p>${esc(m.texto)}</p><small>${haceCuanto(m.creado)} · ${
    m.enviado ? `✓ Enviado a ${m.enviadoA ?? 0} ${m.enviadoA === 1 ? "teléfono" : "teléfonos"}` : "⏳ En camino…"}</small></div>`).join("")
    : `<p class="empty">Todavía no has mandado mensajes.</p>`;
}
function pintarRapido() {
  $("msg-rapido").textContent = tokenGH ? "⚡ Envío al instante activado: llega en menos de un minuto." : "Llega en los próximos 30 minutos (cuando corren los avisos).";
  $("msg-rapido").classList.toggle("on", !!tokenGH);
  $("msg-token-quitar").hidden = !tokenGH;
  $("msg-token").placeholder = tokenGH ? "Llave guardada ✓ (pega otra para cambiarla)" : "github_pat_…";
}
const contarMsg = () => { $("msg-cuenta").textContent = `${$("msg-txt").value.length}/300`; };
$("msg-txt").addEventListener("input", contarMsg);
$("mensajeBtn").onclick = () => { $("perfilDlg").close(); $("msg-err").textContent = ""; contarMsg(); pintarRapido(); pintarMensajes(); $("msgDlg").showModal(); };
$("msg-cerrar").onclick = () => $("msgDlg").close();
// Arranca el programa de avisos en GitHub al momento (si hay llave): lo usan el chat, los comentarios, los eventos
// y los mensajes al equipo, desde el teléfono de cualquiera del equipo. Sin llave, sale en la próxima vuelta (cada 30 min).
let ultimoDisparo = 0;
// El teléfono a veces pone la primera letra en mayúscula o deja espacios al pegar: se corrige solo
const limpiarLlave = t => String(t || "").replace(/\s+/g, "").replace(/^github_pat_/i, "github_pat_").replace(/^ghp_/i, "ghp_");
async function dispararAvisos(conAviso) {
  if (!tokenGH || DEMO) return false;
  if (Date.now() - ultimoDisparo < 8000) return true;   // varios cambios seguidos: con una vuelta basta
  ultimoDisparo = Date.now();
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO_GH}/actions/workflows/avisos.yml/dispatches`, {
      method: "POST", body: JSON.stringify({ ref: "main" }),
      headers: { Authorization: "Bearer " + limpiarLlave(tokenGH), Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } });
    if (r.status === 204) return true;
    if (conAviso) $("msg-err").textContent = "La llave de GitHub no funcionó (venció o le faltan permisos). El mensaje igual sale en los próximos 30 min.";
  } catch { if (conAviso) $("msg-err").textContent = "No se pudo avisar a GitHub ahora. El mensaje igual sale en los próximos 30 min."; }
  return false;
}
$("msgFrm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const texto = $("msg-txt").value.trim(); if (!texto) return;
  $("msg-enviar").disabled = true; $("msg-err").textContent = "";
  try {
    await FS.addDoc(FS.collection(db, "mensajes"), { texto: texto.slice(0, 300), de: (auth.currentUser.email || "").toLowerCase(), creado: FS.serverTimestamp() });
    $("msg-txt").value = ""; contarMsg(); vibrar(15);
    const rapido = await dispararAvisos(true);
    toast(rapido ? "📣 Enviado: llega en menos de un minuto" : "📣 Guardado: llega en los próximos 30 min");
  } catch (e) { $("msg-err").textContent = "No se pudo enviar: " + msg(e); }
  finally { $("msg-enviar").disabled = false; }
});
$("msg-token-ok").onclick = async () => {
  const t = $("msg-token").value.trim(); if (!t) return;
  try { await FS.setDoc(FS.doc(db, "config", "disparador"), { token: limpiarLlave(t) }); $("msg-token").value = ""; toast("Llave guardada ✓"); }
  catch (e) { $("msg-err").textContent = "No se pudo guardar la llave: " + msg(e); }
};
$("msg-token-quitar").onclick = async () => { try { await FS.deleteDoc(FS.doc(db, "config", "disparador")); toast("Llave quitada"); } catch {} };

/* ---------- Chat del equipo: mensajes, fotos, videos cortos, archivos y propuestas con votos ----------
   Los archivos se guardan en Firestore partidos en pedazos (hasta 5 MB), porque el almacenamiento de archivos de Firebase pide tarjeta. */
const MAX_ARCHIVO = 5 * 1024 * 1024, PEDAZO = 700000;
let chat = [], chatProp = false, chatArchivo = null, adjURL = {}, adjCargando = {};
const tamano = b => b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1024 / 1024).toFixed(1) + " MB";
const icoArchivo = (m, n) => /pdf/.test(m) ? "📄" : /video/.test(m) ? "🎬" : /audio/.test(m) ? "🎧" : /sheet|excel|csv/.test(m + n) ? "📊" : /presentation|powerpoint|\.key$|\.pptx?$/.test(m + n) ? "📽️" : /word|\.docx?$/.test(m + n) ? "📝" : /zip/.test(m) ? "🗜️" : "📎";
const leerChatVisto = () => { try { return +localStorage.getItem("chatVisto") || 0; } catch { return 0; } };
function marcarChatLeido() { try { localStorage.setItem("chatVisto", Date.now()); } catch {} $("chatBadge").hidden = true; }
function escucharChat() {
  if (DEMO) return;
  unsubAdmin.push(FS.onSnapshot(FS.query(FS.collection(db, "chat"), FS.orderBy("creado", "desc"), FS.limit(80)), s => {
    chat = s.docs.map(d => { const x = d.data({ serverTimestamps: "estimate" }); return { id: d.id, ...x, creado: x.creado?.toDate?.() }; }).reverse();
    if (vista === "chat" && !document.hidden) marcarChatLeido();
    const yo = (auth.currentUser.email || "").toLowerCase(), visto = leerChatVisto();
    const nuevos = chat.filter(m => m.de !== yo && m.creado && +m.creado > visto).length;
    $("chatBadge").hidden = !nuevos || vista === "chat"; $("chatBadge").textContent = nuevos > 9 ? "9+" : nuevos;
    pintarChat();
  }, () => { $("chatLista").innerHTML = `<p class="empty">No se pudo abrir el chat.</p>`; }));
}
const diaChat = d => { if (!d) return "Hoy"; const k = key(d), t = hoy(), ay = new Date(); ay.setDate(ay.getDate() - 1);
  return k === t ? "Hoy" : k === key(ay) ? "Ayer" : largo(k).replace(/^./, c => c.toUpperCase()); };
function htmlAdj(m) {
  const a = m.adj; if (!a) return "";
  const url = adjURL[m.id];
  if (a.img) return `<div class="cm-img${url ? "" : " cargando"}" data-adj="${esc(m.id)}" style="aspect-ratio:${a.ancho || 4}/${a.alto || 3}">${url ? `<img src="${url}" alt="${esc(a.nombre)}">` : ""}</div>`;
  if (/^video\//.test(a.mime) && url) return `<video class="cm-video" src="${url}" controls playsinline preload="metadata"></video>`;
  return `<button type="button" class="cm-file" data-abrir="${esc(m.id)}"><span>${icoArchivo(a.mime || "", a.nombre || "")}</span><div><b>${esc(a.nombre)}</b><small>${tamano(a.tam || 0)} · ${adjCargando[m.id] ? "Abriendo…" : /^video\//.test(a.mime) ? "Tocar para ver" : "Tocar para abrir"}</small></div></button>`;
}
function pintarChat(alFinal) {
  if (vista !== "chat" && !alFinal) return;
  const lista = $("chatLista"), abajo = alFinal || lista.scrollHeight - lista.scrollTop - lista.clientHeight < 80;
  const yo = DEMO ? "tu@demo" : (auth?.currentUser?.email || "").toLowerCase(), uid = DEMO ? "demo" : auth?.currentUser?.uid;
  let h = "", diaAnt = "";
  for (const m of chat) {
    const d = diaChat(m.creado); if (d !== diaAnt) { h += `<div class="cm-dia"><span>${esc(d)}</span></div>`; diaAnt = d; }
    const mio = m.de === yo, prop = m.tipo === "propuesta", votos = Object.values(m.votos || {}), mi = (m.votos || {})[uid];
    const hora = m.creado ? hora12(`${String(m.creado.getHours()).padStart(2, "0")}:${String(m.creado.getMinutes()).padStart(2, "0")}`) : "ahora";
    h += `<div class="cm${mio ? " mio" : ""}${prop ? " prop" : ""}">
      <div class="cm-cab"><b>${esc(mio ? "Tú" : nombreDe(m.de))}</b><small>${hora}</small>${mio || soyAdmin ? `<button type="button" class="tarea-x" data-borrar="${esc(m.id)}" aria-label="Borrar mensaje">×</button>` : ""}</div>
      ${prop ? `<span class="cm-tag">💡 Propuesta</span>` : ""}${htmlAdj(m)}${m.texto ? `<p>${conEnlaces(m.texto).replace(/\n/g, "<br>")}</p>` : ""}
      ${prop ? `<div class="cm-votos"><button type="button" data-voto="si" data-id="${esc(m.id)}" class="${mi === "si" ? "on" : ""}">👍 ${votos.filter(v => v === "si").length}</button><button type="button" data-voto="no" data-id="${esc(m.id)}" class="${mi === "no" ? "on" : ""}">👎 ${votos.filter(v => v === "no").length}</button></div>` : ""}
    </div>`;
  }
  lista.innerHTML = h || `<p class="empty">Todavía no hay mensajes. Manden ideas, fotos, archivos o propuestas aquí. 📎💡</p>`;
  for (const el of lista.querySelectorAll(".cm-img.cargando")) cargarAdj(el.dataset.adj);   // las fotos se bajan solas
  if (abajo) lista.scrollTop = lista.scrollHeight;
}
async function cargarAdj(id) {
  if (adjURL[id] || adjCargando[id] || DEMO) return adjURL[id];
  const m = chat.find(x => x.id === id); if (!m?.adj) return;
  adjCargando[id] = true;
  try {
    const s = await FS.getDocs(FS.query(FS.collection(db, "chat", id, "partes"), FS.orderBy(FS.documentId())));
    const b64 = s.docs.map(d => d.data().d).join(""), bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    adjURL[id] = URL.createObjectURL(new Blob([bytes], { type: m.adj.mime || "application/octet-stream" }));
  } catch { toast("⚠️ No se pudo bajar el archivo"); }
  adjCargando[id] = false; pintarChat(); return adjURL[id];
}
$("chatLista").addEventListener("click", async ev => {
  const v = ev.target.closest("[data-voto]"), del = ev.target.closest("[data-borrar]"), ab = ev.target.closest("[data-abrir]"), img = ev.target.closest(".cm-img img");
  if (v) {
    const m = chat.find(x => x.id === v.dataset.id), uid = DEMO ? "demo" : auth.currentUser.uid, ya = (m?.votos || {})[uid] === v.dataset.voto;
    vibrar(8);
    if (DEMO) { m.votos = { ...(m.votos || {}) }; if (ya) delete m.votos[uid]; else m.votos[uid] = v.dataset.voto; pintarChat(); return; }
    FS.updateDoc(FS.doc(db, "chat", v.dataset.id), { [`votos.${uid}`]: ya ? FS.deleteField() : v.dataset.voto }).catch(() => toast("⚠️ No se pudo guardar el voto"));
  } else if (del) {
    const m = chat.find(x => x.id === del.dataset.borrar); if (!m) return;
    if (del.dataset.ok !== "1") { del.dataset.ok = "1"; del.textContent = "¿Borrar?"; del.classList.add("seguro"); setTimeout(() => pintarChat(), 3000); return; }
    if (DEMO) { chat = chat.filter(x => x.id !== m.id); pintarChat(); return; }
    try {
      const b = FS.writeBatch(db);
      for (let i = 0; i < (m.adj?.partes || 0); i++) b.delete(FS.doc(db, "chat", m.id, "partes", String(i).padStart(4, "0")));
      b.delete(FS.doc(db, "chat", m.id)); await b.commit();
    } catch { toast("⚠️ No se pudo borrar"); }
  } else if (ab) {
    const m = chat.find(x => x.id === ab.dataset.abrir), url = await cargarAdj(ab.dataset.abrir);
    if (url && !/^video\//.test(m.adj.mime)) { const a = document.createElement("a"); a.href = url; a.download = m.adj.nombre || "archivo"; a.target = "_blank"; document.body.append(a); a.click(); a.remove(); }
  } else if (img) {
    const m = chat.find(x => x.id === img.closest(".cm-img").dataset.adj), a = document.createElement("a");
    a.href = img.src; a.download = m?.adj?.nombre || "foto.jpg"; a.target = "_blank"; document.body.append(a); a.click(); a.remove();
  }
});
// Escribir: la caja crece con el texto; Enter manda (Shift+Enter = otra línea) en computadora
const crecer = () => { const t = $("chatTxt"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 140) + "px"; };
$("chatTxt").addEventListener("input", crecer);
$("chatTxt").addEventListener("keydown", ev => { if (ev.key === "Enter" && !ev.shiftKey && matchMedia("(pointer:fine)").matches) { ev.preventDefault(); $("chatFrm").requestSubmit(); } });
$("chatProp").onclick = () => { chatProp = !chatProp; $("chatProp").classList.toggle("on", chatProp); $("chatProp").setAttribute("aria-pressed", chatProp); $("chatPropNota").hidden = !chatProp; ajustarChat(); };
$("chatClip").onclick = () => $("chatFile").click();
$("chatAdjX").onclick = () => { chatArchivo = null; $("chatAdj").hidden = true; $("chatFile").value = ""; ajustarChat(); };
// Fotos: se achican (máx. 1600 px) y se guardan como JPG para que pesen poco
async function achicarFoto(f) {
  const img = await createImageBitmap(f).catch(() => null); if (!img) return null;
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .82));
  return { blob, ancho: c.width, alto: c.height };
}
$("chatFile").addEventListener("change", async () => {
  const f = $("chatFile").files[0]; if (!f) return; $("chatErr").textContent = "";
  let info = { blob: f, nombre: f.name, mime: f.type || "application/octet-stream" };
  if (/^image\//.test(f.type) && !/gif|svg/.test(f.type)) {
    const p = await achicarFoto(f);
    if (p) info = { blob: p.blob, nombre: f.name.replace(/\.[^.]+$/, "") + ".jpg", mime: "image/jpeg", img: true, ancho: p.ancho, alto: p.alto };
  }
  if (info.blob.size > MAX_ARCHIVO) { $("chatErr").textContent = `“${f.name}” pesa ${tamano(info.blob.size)}. El máximo es 5 MB: para videos largos manda el link de Drive o YouTube.`; $("chatFile").value = ""; return; }
  chatArchivo = info;
  $("chatAdjIco").textContent = info.img ? "📷" : icoArchivo(info.mime, info.nombre);
  $("chatAdjNom").textContent = info.nombre; $("chatAdjTam").textContent = tamano(info.blob.size); $("chatAdj").hidden = false; ajustarChat();
});
const aBase64 = blob => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = mal; r.readAsDataURL(blob); });
$("chatFrm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const texto = $("chatTxt").value.trim(); if (!texto && !chatArchivo) return;
  $("chatEnviar").disabled = true; $("chatErr").textContent = "";
  if (DEMO) {   // vista de prueba: el mensaje solo se ve aquí
    const id = "d" + Date.now(), m = { id, de: "tu@demo", texto, creado: new Date(), tipo: chatProp ? "propuesta" : "msg" };
    if (chatArchivo) { m.adj = { nombre: chatArchivo.nombre, mime: chatArchivo.mime, tam: chatArchivo.blob.size, img: chatArchivo.img, ancho: chatArchivo.ancho, alto: chatArchivo.alto }; adjURL[id] = URL.createObjectURL(chatArchivo.blob); }
    chat.push(m); $("chatTxt").value = ""; crecer(); $("chatAdjX").click(); if (chatProp) $("chatProp").click();
    $("chatEnviar").disabled = false; pintarChat(true); return;
  }
  try {
    const ref = FS.doc(FS.collection(db, "chat")), b = FS.writeBatch(db);
    const datos = { de: (auth.currentUser.email || "").toLowerCase(), texto: texto.slice(0, 1000), creado: FS.serverTimestamp(), tipo: chatProp ? "propuesta" : "msg" };
    if (chatArchivo) {
      const b64 = await aBase64(chatArchivo.blob), partes = Math.ceil(b64.length / PEDAZO) || 1;
      datos.adj = { nombre: chatArchivo.nombre.slice(0, 120), mime: chatArchivo.mime, tam: chatArchivo.blob.size, partes, ...(chatArchivo.img ? { img: true, ancho: chatArchivo.ancho, alto: chatArchivo.alto } : {}) };
      adjURL[ref.id] = URL.createObjectURL(chatArchivo.blob);   // se ve al momento sin volver a bajarla
      b.set(ref, datos);
      for (let i = 0; i < partes; i++) b.set(FS.doc(db, "chat", ref.id, "partes", String(i).padStart(4, "0")), { d: b64.slice(i * PEDAZO, (i + 1) * PEDAZO) });
    } else b.set(ref, datos);
    await b.commit();
    $("chatTxt").value = ""; crecer(); $("chatAdjX").click(); if (chatProp) $("chatProp").click(); vibrar(10);
    dispararAvisos();
    pintarChat(true);
  } catch (e) { $("chatErr").textContent = "No se pudo enviar: " + msg(e); }
  finally { $("chatEnviar").disabled = false; }
});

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
  const hora = $("f-hora").value, fin = hora ? $("f-fin").value : "";
  const data = { titulo: $("f-titulo").value.trim(), fecha: $("f-fecha").value, hora, tipo: $("f-tipo").value,
    lugar: $("f-lugar").value.trim(), quien: $("f-quien").value.trim(), notas: $("f-notas").value.trim(),
    editadoPor: auth?.currentUser?.email || "", editado: DEMO ? null : FS.serverTimestamp() };
  if (fin) data.fin = fin;
  // Mantener los pendientes (al editar, los más recientes; al duplicar, sin marcar)
  const ts = editId ? eventos.find(x => x.id === editId)?.tareas : formTareas;
  if (ts?.length) data.tareas = ts;
  if (!data.titulo || !data.fecha) { $("f-err").textContent = "Pon un título y una fecha."; return; }
  if (fin && fin <= hora) { $("f-err").textContent = "La hora de fin tiene que ser después del comienzo."; return; }
  // Repetir: crea varias copias (cada semana, cada 2 semanas o cada mes)
  const rep = editId ? "" : $("f-rep").value, veces = rep ? Math.min(12, Math.max(2, +$("f-veces").value || 2)) : 1;
  const fechas = [data.fecha];
  for (let i = 1; i < veces; i++) { const d = parse(data.fecha); if (rep === "mes") d.setMonth(d.getMonth() + i); else d.setDate(d.getDate() + i * +rep); fechas.push(key(d)); }
  $("f-guardar").disabled = true; $("f-err").textContent = "";
  try {
    // Sin conexión, Firestore guarda el cambio y lo sube solo al volver el internet; no hace falta esperar
    let p;
    if (DEMO) {
      const e = { ...data, editado: null };
      if (editId) eventos = eventos.map(x => x.id === editId ? { ...e, id: editId } : x);
      else fechas.forEach((f, i) => eventos.push({ ...e, fecha: f, id: "d" + Date.now() + i }));
      p = Promise.resolve();
    } else if (editId) p = FS.setDoc(FS.doc(col, editId), data);
    else if (fechas.length === 1) p = FS.addDoc(col, data);
    else { const lote = FS.writeBatch(db); fechas.forEach(f => lote.set(FS.doc(col), { ...data, fecha: f })); p = lote.commit(); }
    p.catch(e => { $("status").textContent = e.code === "permission-denied" ? "No tienes permiso para editar." : "Un cambio no se pudo guardar."; toast("⚠️ No se pudo guardar"); });
    sel = data.fecha; const d = parse(sel); ver = new Date(d.getFullYear(), d.getMonth(), 1);
    $("dlg").close(); render(); vibrar(12);
    dispararAvisos();
    toast(editId ? "Cambios guardados ✓" : fechas.length > 1 ? `${fechas.length} eventos creados ✓` : "Evento guardado ✓");
  } finally { $("f-guardar").disabled = false; }
});
$("f-borrar").onclick = () => {
  const b = $("f-borrar");
  if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "¿Seguro? Toca otra vez"; return; }
  const id = editId, copia = eventos.find(x => x.id === id);
  const { id: _, ...datos } = copia || {};
  if (DEMO) { eventos = eventos.filter(x => x.id !== id); render(); }
  else FS.deleteDoc(FS.doc(col, id)).catch(() => { $("status").textContent = "No se pudo borrar."; toast("⚠️ No se pudo borrar"); });
  $("dlg").close(); vibrar([10, 40, 10]);
  toast(`Borrado: ${copia?.titulo || "evento"}`, "Deshacer", () => {
    if (!copia) return;
    if (DEMO) { eventos.push(copia); render(); }
    else FS.setDoc(FS.doc(col, id), { ...datos, editado: FS.serverTimestamp() }).catch(() => toast("⚠️ No se pudo recuperar"));
    toast("Recuperado ✓");
  });
};

render();

/* ---------- Arranque ---------- */
if (DEMO) {
  // Ejemplos solo para la vista previa; no se guardan en ningún sitio
  const k = n => { const d = new Date(); d.setDate(d.getDate() + n); return key(d); };
  eventos = [
    { id: "a", titulo: "Grabación episodio 2", fecha: k(2), hora: "18:00", fin: "20:00", tipo: "grabacion", lugar: "Estudio", quien: "Jeriel, Karyan, Ana", notas: "Llevar micrófonos. Guion: https://docs.google.com/ejemplo" },
    { id: "d", titulo: "Entrevista con invitado", fecha: k(-3), hora: "15:00", tipo: "entrevista", lugar: "Zoom", quien: "Ana" },
    { id: "b", titulo: "Reunión de producción", fecha: k(0), hora: "20:00", tipo: "reunion", lugar: "Zoom", quien: "Todos" },
    { id: "c", titulo: "Subir clip de Lockward", fecha: k(4), hora: "12:00", tipo: "publicacion", quien: "Isa" }
  ];
  $("cargando").hidden = true; $("login").hidden = true; $("app").hidden = false; $("who").textContent = "Vista previa (los cambios no se guardan)";
  puedoEditar = true; $("status").textContent = "Vista previa con ejemplos."; render();
  // Chat de ejemplo (una foto dibujada aquí mismo, un PDF y una propuesta con votos)
  const hace = min => new Date(Date.now() - min * 60000), c = document.createElement("canvas"); c.width = 800; c.height = 600;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 800, 600); gr.addColorStop(0, "#1b1b1b"); gr.addColorStop(1, "#3d7a0a"); g.fillStyle = gr; g.fillRect(0, 0, 800, 600);
  g.fillStyle = "#8fd12a"; g.font = "900 46px Poppins, Arial Black, sans-serif"; g.fillText("EPISODIO 2", 60, 300); g.fillStyle = "#fff"; g.font = "700 30px Poppins, Arial, sans-serif"; g.fillText("Portada · propuesta", 60, 350);
  adjURL.f1 = c.toDataURL("image/jpeg", .9);
  chat = [
    { id: "m1", de: "karyan@demo", texto: "Buenas! Ya tengo el guion del episodio 2 📝", creado: hace(190), tipo: "msg" },
    { id: "m2", de: "ana@demo", texto: "Aquí está", creado: hace(186), tipo: "msg", adj: { nombre: "Guion episodio 2.pdf", mime: "application/pdf", tam: 248000 } },
    { id: "m3", de: "isa@demo", texto: "Así quedaría la portada 👀", creado: hace(95), tipo: "msg", adj: { nombre: "portada.jpg", mime: "image/jpeg", tam: 182000, img: true, ancho: 800, alto: 600 } },
    { id: "m4", de: "victor@demo", texto: "¿Grabamos el próximo en exteriores, en el Viejo San Juan?", creado: hace(40), tipo: "propuesta", votos: { a: "si", b: "si", c: "no" } }
  ];
  chat[2].id = "f1"; $("chatBadge").textContent = "2"; $("chatBadge").hidden = false;
} else if (SIN_CONFIG) {
  $("cargando").hidden = true; $("login").hidden = false; $("l-err").textContent = "La app todavía no está conectada a Firebase.";
} else {
  arrancar();
}

/* ---------- Arranque con pantalla de carga, plan B y aviso de errores ---------- */
// Entrada directa: apenas la app está lista, se quita la pantalla de carga (sin logo ni animación)
function quitarCarga(luego) { $("cargando").hidden = true; luego(); }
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
      clearTimeout(lento);
      if ($("cargando").hidden) { try { alEntrar(u); } catch (e) { mostrarFallo(e); } return; }   // cambios de sesión después de abrir
      quitarCarga(() => { try { alEntrar(u); } catch (e) { mostrarFallo(e); } });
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

/* ---------- Se actualiza sola ----------
   El iPhone no deja recargar la app a mano y la "despierta" como estaba, así que cada vez que se abre o se
   vuelve a ella revisa version.json; si hay una versión nueva, se recarga sola (si no estás escribiendo algo). */
let revisandoVersion = false;
async function revisarVersion() {
  if (DEMO || revisandoVersion || !navigator.onLine) return;
  revisandoVersion = true;
  try {
    const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
    const nueva = r.ok ? (await r.json()).v : 0;
    if (nueva > VERSION) {
      let ya = 0; try { ya = +sessionStorage.getItem("recargadoA") || 0; } catch {}
      if (ya >= nueva) return;   // ya lo intentó: no se queda recargando en círculo
      const ocupado = document.querySelector("dialog[open]") || $("chatTxt").value.trim() || chatArchivo;
      if (ocupado) { toast("✨ Hay una versión nueva", "Actualizar", () => actualizarYa(nueva)); return; }
      actualizarYa(nueva);
    }
  } catch {} finally { revisandoVersion = false; }
}
async function actualizarYa(nueva) {
  try { sessionStorage.setItem("recargadoA", String(nueva)); } catch {}
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch {}
  location.reload();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) revisarVersion(); });
addEventListener("focus", () => revisarVersion());
setInterval(() => { if (!document.hidden) revisarVersion(); }, 15 * 60 * 1000);
setTimeout(revisarVersion, 1500);
