// Programa de avisos de En La Brega · corre en GitHub Actions cada 30 minutos.
// Lee los eventos de Firebase y manda notificaciones a los teléfonos del equipo:
//   - 1 día antes y ~1 hora antes de cada evento con hora
//   - la noche antes (7:00 pm) si el evento no tiene hora
//   - cuando alguien añade o cambia un evento (a todos menos a quien lo hizo)
//   - los domingos desde las 7:00 pm, un resumen de la semana que viene
//   - los mensajes al equipo que Jeriel manda desde la app (a todos)
//   - lo nuevo en el chat del equipo (a todos menos a quien lo mandó)
// Secretos (en GitHub, nunca en el código): FIREBASE_SA, VAPID_PRIVADA.
import admin from "firebase-admin";
import webpush from "web-push";

const ADMIN = "0311jerielm@gmail.com";
const VAPID_PUBLICA = "BDf88vTyBfrpAvRM0WVmFCx5MQttgncxcynkDaTigGUgwpcdKsclRsmJ2CKY_tqp8a029VpTbgCHTWRfp9PTPvg";
const URL_APP = "https://enlabrega-calendario.web.app/";
const ZONA = "-04:00";                         // Puerto Rico (no cambia de hora)
const PRUEBA = process.argv.includes("--prueba");   // solo muestra lo que mandaría
const PING = process.env.PING === "true";            // manda una notificación de prueba a todos
const TIPOS = { grabacion: "Grabación", reunion: "Reunión", publicacion: "Publicación", entrevista: "Entrevista", otro: "Otro" };
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MIN = 60 * 1000, HORA = 60 * MIN;

// Windows a veces le pone un carácter invisible (BOM) o espacios a los secretos: se limpian
const limpio = s => (s || "").replace(/^\uFEFF/, "").trim();
const sa = JSON.parse(limpio(process.env.FIREBASE_SA) || "null");
if (!sa) throw new Error("Falta el secreto FIREBASE_SA");
if (!process.env.VAPID_PRIVADA && !PRUEBA) throw new Error("Falta el secreto VAPID_PRIVADA");
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
if (!PRUEBA) webpush.setVapidDetails(URL_APP, VAPID_PUBLICA, limpio(process.env.VAPID_PRIVADA));

const inicio = e => new Date(`${e.fecha}T${e.hora || "00:00"}:00${ZONA}`);
const hora12 = h => { if (!h) return ""; let [H, M] = h.split(":").map(Number); const ap = H < 12 ? "am" : "pm"; H = H % 12 || 12; return `${H}:${String(M).padStart(2, "0")} ${ap}`; };
const fechaCorta = f => { const [y, m, d] = f.split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d)); return `${DIAS[dt.getUTCDay()]} ${d} ${MESES[m - 1]}`; };
const rango = e => e.hora ? hora12(e.hora) + (e.fin ? "–" + hora12(e.fin) : "") : "";
const detalle = e => [fechaCorta(e.fecha), rango(e), e.lugar].filter(Boolean).join(" · ");
const tipo = e => TIPOS[e.tipo] || "Evento";
const EMOJI = { grabacion: "🎬", reunion: "🗣️", publicacion: "📲", entrevista: "🎙️", otro: "📌" };
const em = e => EMOJI[e.tipo] || "📌";

async function main() {
  const ahora = new Date();

  // Quién está en el equipo (solo ellos reciben avisos)
  const eq = (await db.doc("config/equipo").get()).data() || {};
  const equipo = new Set([ADMIN, ...(eq.editores || []), ...(eq.miembros || [])].map(s => s.toLowerCase()));

  const subs = (await db.collection("suscripciones").get()).docs
    .map(d => ({ id: d.id, ...d.data() })).filter(s => equipo.has((s.email || "").toLowerCase()));
  const eventos = (await db.collection("eventos").get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const estadoRef = db.doc("sistema/avisos");
  const estado = (await estadoRef.get()).data();
  const ultima = estado?.ultimaRevision?.toDate() || null;   // primera vez: no avisa de eventos viejos

  const enviadosRef = db.collection("avisosEnviados");
  const yaEnviado = async clave => (await enviadosRef.doc(clave).get()).exists;
  const mensajes = [];   // {clave, para: (email)=>bool, title, body, url, tag}
  if (PING) mensajes.push({ clave: `ping__${ahora.getTime()}`, para: () => true, url: URL_APP, tag: "ping",
    title: "En La Brega · Calendario", body: "¡Las notificaciones funcionan! ✅" });

  // Mensajes al equipo (los manda el admin desde la app): a todos, una sola vez. Los de hace más de 2 días ya no.
  const msgs = (await db.collection("mensajes").orderBy("creado", "desc").limit(10).get()).docs;
  for (const d of msgs) {
    const x = d.data(), creado = x.creado?.toDate?.();
    if (x.enviado || (creado && ahora - creado > 48 * HORA)) continue;
    mensajes.push({ clave: `msg__${d.id}`, para: () => true, url: URL_APP, tag: `msg-${d.id}`,
      title: "📣 Mensaje de Jeriel", body: String(x.texto || "").slice(0, 300), marcarMsg: d.id });
  }

  // Resumen de la semana: los domingos desde las 7:00 pm (hora de PR), una vez por semana
  const pr = new Date(ahora.getTime() - 4 * HORA);                        // "reloj" de Puerto Rico en UTC
  if (pr.getUTCDay() === 0 && pr.getUTCHours() >= 19) {
    const hoyPR = pr.toISOString().slice(0, 10);
    const en7 = new Date(pr.getTime() + 7 * 24 * HORA).toISOString().slice(0, 10);
    const semana = eventos.filter(e => e.fecha > hoyPR && e.fecha <= en7).sort((a, b) => (a.fecha + (a.hora || "99")).localeCompare(b.fecha + (b.hora || "99")));
    if (semana.length) {
      const lineas = semana.slice(0, 5).map(e => `${em(e)} ${fechaCorta(e.fecha)}${e.hora ? " " + hora12(e.hora) : ""} · ${e.titulo}`);
      if (semana.length > 5) lineas.push(`…y ${semana.length - 5} más`);
      mensajes.push({ clave: `semana__${hoyPR}`, para: () => true, url: URL_APP, tag: "semana",
        title: `📆 Tu semana en La Brega · ${semana.length} ${semana.length === 1 ? "evento" : "eventos"}`, body: lineas.join("\n") });
    }
  }

  for (const e of eventos) {
    if (!e.fecha) continue;
    const t0 = inicio(e), falta = t0 - ahora, cuando = `${e.fecha}T${e.hora || ""}`;
    const url = `${URL_APP}?dia=${e.fecha}`, todos = () => true;

    if (e.hora) {
      // 1 día antes (si se creó con menos de 2 horas, solo va el de 1 hora)
      if (falta <= 24 * HORA && falta > 2 * HORA)
        mensajes.push({ clave: `${e.id}__dia__${cuando}`, para: todos, url, tag: e.id,
          title: `${em(e)} Mañana: ${e.titulo}`, body: `${tipo(e)} · ${detalle(e)}` });
      // ~1 hora antes (el programa corre cada 30 min, así que llega entre 75 y 30 min antes)
      if (falta <= 75 * MIN && falta > -10 * MIN)
        mensajes.push({ clave: `${e.id}__hora__${cuando}`, para: todos, url, tag: e.id,
          title: `${em(e)} En 1 hora: ${e.titulo}`, body: `${rango(e)}${e.lugar ? " · " + e.lugar : ""}${e.quien ? " · " + e.quien : ""}` });
    } else {
      // Sin hora: la noche antes a las 7:00 pm, hasta el mediodía del día
      const nocheAntes = new Date(t0.getTime() - 5 * HORA), mediodia = new Date(t0.getTime() + 12 * HORA);
      if (ahora >= nocheAntes && ahora < mediodia)
        mensajes.push({ clave: `${e.id}__manana__${cuando}`, para: todos, url, tag: e.id,
          title: `${em(e)} Mañana: ${e.titulo}`, body: `${tipo(e)} · ${detalle(e)}` });
    }

    // Nuevo o cambiado desde la última revisión (no avisa de eventos que ya pasaron)
    const editado = e.editado?.toDate?.();
    if (ultima && editado && editado > ultima && t0 > ahora - 12 * HORA) {
      const visto = await yaEnviado(`${e.id}__visto`);
      const autor = (e.editadoPor || "").toLowerCase(), quien = autor.split("@")[0];
      mensajes.push({ clave: `${e.id}__cambio__${editado.getTime()}`, para: m => m !== autor, url, tag: e.id,
        title: `${em(e)} ${visto ? "Cambió" : "Nuevo"}: ${e.titulo}`,
        body: `${tipo(e)} · ${detalle(e)}${quien ? " · por " + quien : ""}`, marcarVisto: e.id });
    }
  }

  // Comentarios nuevos (de eventos de la última semana en adelante): a todos menos a quien comentó
  if (ultima) {
    const NOMBRES = ["Jeriel", "Karyan", "Ana", "Isa", "Victor"];
    const nombre = c => NOMBRES.find(n => c.includes(n.toLowerCase())) || c.split("@")[0];
    for (const e of eventos.filter(e => e.fecha && inicio(e) > ahora - 7 * 24 * HORA)) {
      const coms = await db.collection(`eventos/${e.id}/comentarios`).where("creado", ">", admin.firestore.Timestamp.fromDate(ultima)).get();
      for (const d of coms.docs) {
        const c = d.data(), autor = (c.email || "").toLowerCase();
        mensajes.push({ clave: `${e.id}__com__${d.id}`, para: m => m !== autor, url: `${URL_APP}?dia=${e.fecha}`, tag: `com-${e.id}`,
          title: `💬 ${nombre(autor)} · ${e.titulo}`, body: String(c.texto || "").slice(0, 160) });
      }
    }
  }

  // Chat del equipo: lo nuevo desde la última revisión, a todos menos a quien lo mandó
  if (ultima) {
    const NOMBRES = ["Jeriel", "Karyan", "Ana", "Isa", "Victor"];
    const nombre = c => NOMBRES.find(n => c.includes(n.toLowerCase())) || c.split("@")[0];
    const nuevos = await db.collection("chat").where("creado", ">", admin.firestore.Timestamp.fromDate(ultima)).orderBy("creado").get();
    for (const d of nuevos.docs) {
      const c = d.data(), autor = (c.de || "").toLowerCase(), a = c.adj;
      const que = a ? (a.img ? "📷 Foto" : /^video\//.test(a.mime || "") ? "🎬 Video" : `📎 ${a.nombre}`) : "";
      const texto = [que, String(c.texto || "")].filter(Boolean).join(" · ").slice(0, 160);
      mensajes.push({ clave: `chat__${d.id}`, para: m => m !== autor, url: `${URL_APP}?chat`, tag: "chat",
        title: `${c.tipo === "propuesta" ? "💡 Propuesta" : "💬 Chat"} · ${nombre(autor)}`, body: texto });
    }
  }

  let mandados = 0, borradas = 0;
  for (const m of mensajes) {
    if (await yaEnviado(m.clave)) continue;
    let aEste = 0;
    const payload = JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag, badge: URL_APP + "iconos/aviso-hoja-96.png" });
    for (const s of subs.filter(s => m.para((s.email || "").toLowerCase()))) {
      if (PRUEBA) { console.log(`[prueba] ${s.email}: ${m.title} — ${m.body}`); continue; }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: "high" });
        mandados++; aEste++;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) { await db.doc(`suscripciones/${s.id}`).delete(); borradas++; }   // teléfono ya no existe
        else console.warn("No se pudo enviar a", s.email, err.statusCode || err.message);
      }
    }
    if (!PRUEBA) {
      await enviadosRef.doc(m.clave).set({ enviado: admin.firestore.FieldValue.serverTimestamp() });
      if (m.marcarMsg) await db.doc(`mensajes/${m.marcarMsg}`).update({ enviado: admin.firestore.FieldValue.serverTimestamp(), enviadoA: aEste });
      if (m.marcarVisto) await enviadosRef.doc(`${m.marcarVisto}__visto`).set({ enviado: admin.firestore.FieldValue.serverTimestamp() });
    }
  }
  // Eventos nuevos que nadie más tiene que recibir igual quedan marcados como vistos
  if (!PRUEBA) {
    for (const e of eventos) if (!(await yaEnviado(`${e.id}__visto`))) await enviadosRef.doc(`${e.id}__visto`).set({ enviado: admin.firestore.FieldValue.serverTimestamp() });
    await estadoRef.set({ ultimaRevision: admin.firestore.Timestamp.fromDate(ahora) });
  }
  console.log(`Listo: ${eventos.length} eventos, ${subs.length} teléfonos, ${mensajes.length} avisos revisados, ${mandados} enviados, ${borradas} teléfonos viejos borrados.`);
}

main().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); });
