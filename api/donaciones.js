// Donaciones · Campaña de verano "Regala un libro y el taller de verano a los niños de la residencia"
// (función serverless de Vercel).
//
// Cada $24.990 = 1 libro + 1 cupo en el taller de verano para un niño de la residencia. NO es una venta.
//
// Todo se guarda en el MISMO repositorio PRIVADO de GitHub de los pedidos (ong-pedidos), nunca en el sitio público:
//   donaciones.json                         una línea por donación (nombre, correo, montos, estado…)
//   comprobantes/NO-2026-000001.jpg         el comprobante, con el N° de donación como nombre
//   comprobantes/NO-2026-000001.pdf.parte2  (los PDF de más de 2,5 MB se guardan en partes)
// Los comprobantes solo se pueden ver desde el panel /admin/donaciones, con la contraseña.
//
// Variables de entorno en Vercel:
//   PEDIDOS_TOKEN      (ya existe) token de GitHub con "Contents: Read and write" sobre ong-pedidos
//   DONACIONES_CLAVE   contraseña del panel /admin/donaciones. Vive SOLO en Vercel, nunca en el código del sitio.
//   PEDIDOS_REPO       (opcional) por defecto "lautaropps2/ong-pedidos"
//
// Rutas:
//   POST /api/donaciones?accion=subir         público: sube una parte del comprobante (máx. 2,5 MB) → id firmado
//   POST /api/donaciones?accion=registrar     público: registra la donación → N° NO-2026-000001
//   POST /api/donaciones?accion=consultar     público: estado de una donación (N° + correo de verificación)
//   POST /api/donaciones?accion=entrar        panel: contraseña → sesión de 12 horas
//   GET  /api/donaciones?accion=lista         panel: todas las donaciones
//   POST /api/donaciones?accion=estado        panel: cambia el estado (y el motivo si se rechaza)
//   GET  /api/donaciones?accion=comprobante&n=NO-…&parte=1   panel: archivo del comprobante
//
// Nada se borra: cada cambio es un commit del repositorio privado, con su historial completo.
const crypto = require("crypto");
const zlib = require("zlib");

const API = process.env.GITHUB_API || "https://api.github.com";
const REPO = process.env.PEDIDOS_REPO || "lautaropps2/ong-pedidos";
const BRANCH = process.env.PEDIDOS_RAMA || "main";
const FILE = "donaciones.json";
const CARPETA = "comprobantes";

const PRECIO = 24990;                     // 1 libro + taller de verano para un niño
const ESTADOS = ["Pendiente de verificación", "Verificada", "Rechazada", "Libro comprado", "Entregado a los niños"];
const VALIDAS = ["Verificada", "Libro comprado", "Entregado a los niños"]; // depósito ya verificado
const MAX_NINOS = 10000;
const MAX_MONTO = 2000000000;
const MAX_POR_HORA = 3;                   // donaciones registradas por correo en una hora
const MAX_ARCHIVO = 5 * 1024 * 1024;      // 5 MB
const PARTE = 2.5 * 1024 * 1024;          // cada subida (Vercel acepta hasta 4,5 MB por solicitud)
const TIPOS = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
const TERMINOS = "2026-12-03";            // versión de los términos (terminos-donacion.html); súbela si cambian
const HORAS_SESION = 12;

/* ---------------- GitHub ---------------- */
async function gh(path, opts = {}) {
  const headers = {
    Authorization: `Bearer ${process.env.PEDIDOS_TOKEN}`,
    Accept: opts.accept || "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ong-nuestros-origenes-donaciones",
  };
  if (opts.body) headers["Content-Type"] = "application/json";
  const r = await fetch(API + path, { method: opts.method || "GET", headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (opts.raw) return r;
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!r.ok) {
    const err = new Error(`GitHub ${r.status} en ${path}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

let memo = null; // { at, commit, donaciones }
async function leer(fresco) {
  if (!fresco && memo && Date.now() - memo.at < 10000) return memo;
  let commit = null;
  try {
    commit = (await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`)).object.sha;
  } catch (e) {
    if (e.status !== 404 && e.status !== 409) throw e; // 409: repositorio vacío
  }
  let donaciones = [];
  if (commit) {
    const r = await gh(`/repos/${REPO}/contents/${FILE}?ref=${commit}`, { raw: true, accept: "application/vnd.github.raw+json" });
    if (r.ok) {
      const txt = await r.text();
      donaciones = txt.trim() ? JSON.parse(txt) : [];
      if (!Array.isArray(donaciones)) throw new Error(`${FILE} no contiene una lista de donaciones`);
    } else if (r.status === 404) {
      // Seguro contra pérdidas: antes de tomar la lista como vacía, confirma que el archivo de verdad no existe.
      if (await archivoExiste(commit)) {
        const err = new Error(`GitHub no entregó ${FILE} del commit ${commit.slice(0, 7)}`);
        err.status = 503;
        throw err;
      }
    } else {
      const err = new Error(`GitHub ${r.status} al leer ${FILE}`);
      err.status = r.status;
      throw err;
    }
  }
  memo = { at: Date.now(), commit, donaciones };
  return memo;
}

async function archivoExiste(commit) {
  try {
    const c = await gh(`/repos/${REPO}/git/commits/${commit}`);
    const arbol = await gh(`/repos/${REPO}/git/trees/${c.tree.sha}`);
    return (arbol.tree || []).some((t) => t.path === FILE);
  } catch (e) {
    return true; // ante la duda, nunca se asume que la lista está vacía
  }
}

// Una donación por línea: el historial de GitHub muestra exactamente qué cambió.
function serializar(lista) {
  return "[\n" + lista.map((d) => JSON.stringify(d)).join(",\n") + "\n]\n";
}

// Lee, aplica el cambio y guarda en UN commit (la lista y, si hay, los comprobantes nuevos).
// Si otra persona guardó al mismo tiempo, vuelve a leer y reintenta: así el N° correlativo nunca se repite.
// cambiar(lista) → { resultado, archivos: [{ path, sha }] }
async function guardar(cambiar, mensaje) {
  for (let intento = 0; intento < 6; intento++) {
    const actual = await leer(true);
    if (!actual.commit) {
      const err = new Error("El repositorio privado de donaciones está vacío");
      err.status = 503;
      throw err;
    }
    const lista = actual.donaciones.map((d) => JSON.parse(JSON.stringify(d)));
    const { resultado, archivos = [] } = cambiar(lista);
    if (lista.length < actual.donaciones.length) throw new Error("Se evitó guardar menos donaciones de las que había");
    const base = await gh(`/repos/${REPO}/git/commits/${actual.commit}`);
    const tree = await gh(`/repos/${REPO}/git/trees`, {
      method: "POST",
      body: {
        base_tree: base.tree.sha,
        tree: [{ path: FILE, mode: "100644", type: "blob", content: serializar(lista) }]
          .concat(archivos.map((a) => ({ path: a.path, mode: "100644", type: "blob", sha: a.sha }))),
      },
    });
    const commit = await gh(`/repos/${REPO}/git/commits`, {
      method: "POST",
      body: { message: mensaje, tree: tree.sha, parents: [actual.commit] },
    });
    try {
      await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: commit.sha, force: false } });
      memo = { at: Date.now(), commit: commit.sha, donaciones: lista };
      return resultado;
    } catch (e) {
      if (e.status !== 422 && e.status !== 409) throw e; // 422: alguien guardó antes; se reintenta
      await espera(intento);
    }
  }
  const err = new Error("Hay muchas donaciones al mismo tiempo. Intenta de nuevo en un momento.");
  err.publico = true;
  throw err;
}
const espera = (n) => new Promise((r) => setTimeout(r, 120 + Math.random() * 300 * (n + 1)));

/* ---------------- utilidades ---------------- */
const limpiar = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const pesos = (n) => "$" + Math.round(n).toLocaleString("es-CL");
const librosDe = (cantidad, monto) => Math.max(0, Math.min(cantidad, Math.floor(monto / PRECIO)));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NUMERO = /^NO-\d{4}-\d{6}$/;

// Fecha y año en hora de Chile.
function hoyChile() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function secreto() {
  return process.env.DONACIONES_SECRETO || crypto.createHash("sha256").update("donaciones:" + (process.env.PEDIDOS_TOKEN || "")).digest("hex");
}
const firmar = (texto, clave) => crypto.createHmac("sha256", clave || secreto()).update(texto).digest("base64url");
function iguales(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// Límite simple por IP (en memoria de cada instancia).
const visitas = new Map();
function demasiados(tipo, ip, max, ms) {
  const k = tipo + ":" + ip, ahora = Date.now();
  const lista = (visitas.get(k) || []).filter((t) => ahora - t < ms);
  lista.push(ahora);
  visitas.set(k, lista);
  if (visitas.size > 5000) visitas.clear();
  return lista.length > max;
}
const ipDe = (req) => String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0].trim() || "local";

async function leerCuerpo(req, max) {
  let b = req.body;
  if (b === undefined) {
    b = await new Promise((ok, mal) => {
      let s = "";
      req.on("data", (c) => { s += c; if (s.length > max) { mal(new Error("muy grande")); req.destroy(); } });
      req.on("end", () => ok(s));
      req.on("error", mal);
    });
  }
  if (Buffer.isBuffer(b)) b = b.toString("utf8");
  if (typeof b === "string") b = b ? JSON.parse(b) : {};
  return b && typeof b === "object" ? b : {};
}

function responder(res, status, data, req) {
  const cuerpo = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req && Buffer.byteLength(cuerpo) > 3500000 && /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""))) {
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    return res.end(zlib.gzipSync(cuerpo));
  }
  res.end(cuerpo);
}

/* ---------------- panel: contraseña ---------------- */
// La sesión es "vence.firma": la firma depende de la contraseña, así que al cambiarla en Vercel se cierran todas.
function sesionValida(req) {
  const clave = process.env.DONACIONES_CLAVE;
  if (!clave) return false;
  const m = /^Bearer\s+(\d+)\.([\w-]+)$/.exec(req.headers.authorization || "");
  if (!m || +m[1] < Date.now()) return false;
  return iguales(m[2], firmar("panel:" + m[1], clave));
}

async function entrar(req, res) {
  const clave = process.env.DONACIONES_CLAVE;
  if (!clave) return responder(res, 503, { ok: false, sinClave: true, error: "Falta configurar la contraseña del panel (DONACIONES_CLAVE) en Vercel." });
  if (demasiados("entrar", ipDe(req), 10, 600000)) return responder(res, 429, { ok: false, error: "Demasiados intentos. Espera 10 minutos." });
  let b;
  try { b = await leerCuerpo(req, 2000); } catch (e) { return responder(res, 400, { ok: false, error: "Solicitud no válida." }); }
  if (!iguales(String(b.clave || ""), clave)) {
    await new Promise((r) => setTimeout(r, 700)); // frena a quien prueba contraseñas
    return responder(res, 401, { ok: false, error: "Contraseña incorrecta." });
  }
  const vence = Date.now() + HORAS_SESION * 3600000;
  return responder(res, 200, { ok: true, token: `${vence}.${firmar("panel:" + vence, clave)}`, vence });
}

/* ---------------- público: comprobante ---------------- */
// Cada parte se guarda como "blob" del repositorio privado. La respuesta va firmada para que, al registrar,
// solo se acepten partes subidas por este mismo formulario.
function tipoReal(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 4 && buf.slice(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return "";
}

async function subir(req, res) {
  if (!process.env.PEDIDOS_TOKEN) return responder(res, 503, { ok: false, error: "Las donaciones aún no están conectadas. Escríbenos por WhatsApp." });
  if (demasiados("subir", ipDe(req), 12, 600000)) return responder(res, 429, { ok: false, error: "Subiste muchos archivos seguidos. Espera unos minutos." });
  let b;
  try { b = await leerCuerpo(req, 3700000); } catch (e) { return responder(res, 413, { ok: false, error: "El archivo es demasiado grande (máximo 5 MB)." }); }
  const tipo = String(b.tipo || "");
  const parte = Number(b.parte);
  if (!TIPOS[tipo]) return responder(res, 400, { ok: false, error: "El comprobante debe ser JPG, PNG o PDF." });
  if (!Number.isInteger(parte) || parte < 1 || parte > 2) return responder(res, 400, { ok: false, error: "Archivo no válido." });
  const datos = typeof b.datos === "string" ? b.datos : "";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(datos)) return responder(res, 400, { ok: false, error: "Archivo no válido." });
  const buf = Buffer.from(datos, "base64");
  if (!buf.length || buf.length > PARTE) return responder(res, 413, { ok: false, error: "El archivo es demasiado grande (máximo 5 MB)." });
  if (parte === 1 && tipoReal(buf) !== tipo) return responder(res, 400, { ok: false, error: "El archivo no parece un JPG, PNG o PDF válido." });
  try {
    const blob = await gh(`/repos/${REPO}/git/blobs`, { method: "POST", body: { content: datos, encoding: "base64" } });
    const bytes = buf.length;
    return responder(res, 200, { ok: true, id: blob.sha, bytes, parte, firma: firmar(`${blob.sha}:${bytes}:${tipo}:${parte}`) });
  } catch (e) {
    console.error("[donaciones] subir:", e.message, e.data || "");
    return responder(res, 502, { ok: false, error: "No pudimos subir el comprobante. Intenta de nuevo." });
  }
}

/* ---------------- público: registrar ---------------- */
async function registrar(req, res) {
  if (!process.env.PEDIDOS_TOKEN) return responder(res, 503, { ok: false, error: "Las donaciones aún no están conectadas. Escríbenos por WhatsApp." });
  let b;
  try { b = await leerCuerpo(req, 20000); } catch (e) { return responder(res, 400, { ok: false, error: "Solicitud no válida." }); }

  // Trampas para robots: campo oculto lleno o formulario enviado en menos de 3 segundos.
  if (b.web || (typeof b.t === "number" && b.t >= 0 && b.t < 3000)) {
    return responder(res, 400, { ok: false, error: "No pudimos registrar tu donación. Intenta de nuevo." });
  }
  if (demasiados("registrar", ipDe(req), 8, 600000)) return responder(res, 429, { ok: false, error: "Enviaste muchas donaciones seguidas. Espera unos minutos o escríbenos por WhatsApp." });

  const nombre = limpiar(b.nombre, 100);
  const email = limpiar(b.email, 120).toLowerCase();
  const telefono = limpiar(b.telefono, 30);
  const cantidad = Number(b.cantidad);
  const monto = Number(b.monto);
  const fecha = limpiar(b.fechaTransferencia, 10);
  // Libro y color elegidos en la ventana «Donar» de /biblioteca (vacíos si se donó desde /donar).
  const libro = limpiar(b.libro, 120);
  const color = limpiar(b.color, 40);

  if (nombre.length < 3 || !/\s/.test(nombre)) return responder(res, 400, { ok: false, campo: "nombre", error: "Escribe tu nombre completo (nombre y apellido)." });
  if (!EMAIL.test(email)) return responder(res, 400, { ok: false, campo: "email", error: "Revisa tu email." });
  if (telefono && telefono.replace(/\D/g, "").length < 8) return responder(res, 400, { ok: false, campo: "telefono", error: "Revisa tu teléfono o déjalo en blanco." });
  if (!Number.isInteger(cantidad) || cantidad < 1) return responder(res, 400, { ok: false, campo: "cantidad", error: "Indica para cuántos niños es tu donación (mínimo 1)." });
  if (cantidad > MAX_NINOS) return responder(res, 400, { ok: false, campo: "cantidad", error: "Para donaciones tan grandes escríbenos por WhatsApp." });
  if (!Number.isInteger(monto) || monto < 1 || monto > MAX_MONTO) return responder(res, 400, { ok: false, campo: "monto", error: "Escribe el monto que depositaste, sin puntos ni signos." });
  const hoy = hoyChile();
  const manana = new Date(Date.parse(hoy + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(Date.parse(fecha + "T12:00:00Z")) || fecha < "2025-01-01" || fecha > manana) {
    return responder(res, 400, { ok: false, campo: "fecha", error: "Revisa la fecha de la transferencia." });
  }
  const esperado = cantidad * PRECIO;
  if (monto < esperado && b.aceptaMenor !== true) {
    return responder(res, 400, {
      ok: false, campo: "monto", menor: true,
      error: `El monto es menor a ${pesos(esperado)}. Los aportes inferiores a $24.990 no se asignan a esta campaña; se destinan a los fondos generales de la ONG y no son reembolsables.`,
    });
  }
  if (b.terminos !== true) return responder(res, 400, { ok: false, campo: "terminos", error: "Para continuar, acepta los términos y condiciones." });

  // Comprobante: partes firmadas por "subir", en orden, del mismo tipo y en total máximo 5 MB.
  const c = b.comprobante || {};
  const tipo = String(c.tipo || "");
  const partes = Array.isArray(c.partes) ? c.partes : [];
  if (!TIPOS[tipo] || !partes.length || partes.length > 2) return responder(res, 400, { ok: false, campo: "comprobante", error: "Sube el comprobante de pago (JPG, PNG o PDF)." });
  let bytes = 0;
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i] || {};
    const id = String(p.id || ""), n = Number(p.bytes);
    if (!/^[0-9a-f]{40}$/.test(id) || !Number.isInteger(n) || n < 1 || p.parte !== i + 1 || !iguales(String(p.firma || ""), firmar(`${id}:${n}:${tipo}:${i + 1}`))) {
      return responder(res, 400, { ok: false, campo: "comprobante", error: "Vuelve a subir el comprobante." });
    }
    bytes += n;
  }
  if (bytes > MAX_ARCHIVO) return responder(res, 413, { ok: false, campo: "comprobante", error: "El comprobante pesa más de 5 MB." });

  const creado = new Date().toISOString();
  const anio = hoy.slice(0, 4);
  try {
    const numero = await guardar((lista) => {
      const hace1h = Date.now() - 3600000;
      const recientes = lista.filter((d) => d.email === email && Date.parse(d.creado) > hace1h).length;
      if (recientes >= MAX_POR_HORA) {
        const err = new Error("Ya registraste varias donaciones en la última hora con este email. Espera un rato o escríbenos por WhatsApp.");
        err.publico = true;
        err.status = 429;
        throw err;
      }
      // N° correlativo del año: NO-2026-000001, NO-2026-000002… (nunca se repite: el guardado es atómico)
      const prefijo = `NO-${anio}-`;
      const ultimo = lista.reduce((m, d) => (String(d.numero).startsWith(prefijo) ? Math.max(m, parseInt(d.numero.slice(8), 10) || 0) : m), 0);
      const numero = prefijo + String(ultimo + 1).padStart(6, "0");
      const ext = TIPOS[tipo];
      const rutas = partes.map((p, i) => `${CARPETA}/${numero}.${ext}` + (i ? `.parte${i + 1}` : ""));
      lista.push({
        numero, creado, nombre, email, telefono, libro, color, cantidad,
        montoEsperado: esperado, monto, libros: librosDe(cantidad, monto),
        fechaTransferencia: fecha,
        estado: ESTADOS[0], motivo: "",
        comprobante: { tipo, ext, nombre: limpiar(c.nombre, 120), bytes, partes: partes.map((p) => String(p.id)), rutas },
        fechas: { [ESTADOS[0]]: creado },
        actualizado: creado, por: "web", terminos: TERMINOS,
      });
      return { resultado: numero, archivos: partes.map((p, i) => ({ path: rutas[i], sha: String(p.id) })) };
    }, `Donación ${cantidad} niño${cantidad === 1 ? "" : "s"} · ${pesos(monto)}`);
    return responder(res, 200, { ok: true, numero, estado: ESTADOS[0], libro, color, cantidad, monto, montoEsperado: esperado, libros: librosDe(cantidad, monto) });
  } catch (e) {
    if (e.publico) return responder(res, e.status || 409, { ok: false, error: e.message });
    console.error("[donaciones] registrar:", e.message, e.data || "");
    return responder(res, 502, { ok: false, error: "No pudimos registrar tu donación en este momento. Intenta de nuevo o escríbenos por WhatsApp." });
  }
}

/* ---------------- público: consultar ---------------- */
async function consultar(req, res) {
  if (demasiados("consultar", ipDe(req), 30, 600000)) return responder(res, 429, { ok: false, error: "Demasiadas consultas seguidas. Espera unos minutos." });
  let b;
  try { b = await leerCuerpo(req, 2000); } catch (e) { return responder(res, 400, { ok: false, error: "Solicitud no válida." }); }
  const numero = limpiar(b.numero, 20).toUpperCase();
  const email = limpiar(b.email, 120).toLowerCase();
  if (!NUMERO.test(numero)) return responder(res, 400, { ok: false, error: "El número debe tener el formato NO-2026-000001." });
  if (!EMAIL.test(email)) return responder(res, 400, { ok: false, error: "Escribe el email con el que registraste la donación." });
  if (!process.env.PEDIDOS_TOKEN) return responder(res, 503, { ok: false, error: "La consulta aún no está disponible." });
  let lista;
  try { lista = (await leer(false)).donaciones; } catch (e) {
    console.error("[donaciones] consultar:", e.message);
    return responder(res, 502, { ok: false, error: "No pudimos consultar en este momento. Intenta de nuevo." });
  }
  const d = lista.find((x) => x.numero === numero);
  // Mismo mensaje si no existe o si el email no coincide: así nadie puede adivinar números ajenos.
  if (!d || !iguales(d.email, email)) return responder(res, 404, { ok: false, error: "No encontramos una donación con ese número y ese email." });
  return responder(res, 200, {
    ok: true, numero: d.numero, estado: d.estado, motivo: d.estado === "Rechazada" ? d.motivo || "" : "",
    libro: d.libro || "", color: d.color || "",
    cantidad: d.cantidad, libros: d.libros, monto: d.monto, creado: d.creado, fechas: d.fechas || {},
  });
}

/* ---------------- panel ---------------- */
async function lista(req, res) {
  if (!sesionValida(req)) return responder(res, 401, { ok: false, error: "Tu sesión terminó. Vuelve a escribir la contraseña." });
  const { donaciones } = await leer(true);
  return responder(res, 200, { ok: true, donaciones, estados: ESTADOS, validas: VALIDAS, precio: PRECIO }, req);
}

async function estado(req, res) {
  if (!sesionValida(req)) return responder(res, 401, { ok: false, error: "Tu sesión terminó. Vuelve a escribir la contraseña." });
  let b;
  try { b = await leerCuerpo(req, 200000); } catch (e) { return responder(res, 400, { ok: false, error: "Solicitud no válida." }); }
  const cambios = (Array.isArray(b.cambios) ? b.cambios : []).slice(0, 1000);
  if (!cambios.length) return responder(res, 400, { ok: false, error: "No hay cambios." });
  for (const c of cambios) {
    if (!ESTADOS.includes(c.estado)) return responder(res, 400, { ok: false, error: `Estado no válido: ${c.estado}` });
    if (c.estado === "Rechazada" && limpiar(c.motivo, 300).length < 3) return responder(res, 400, { ok: false, error: "Escribe el motivo del rechazo." });
  }
  const resumen = cambios.length === 1 ? `${cambios[0].numero} → ${cambios[0].estado}` : `${cambios.length} donaciones → ${cambios[0].estado}`;
  try {
    const listos = await guardar((lista) => {
      const ahora = new Date().toISOString();
      const porNumero = new Map(lista.map((d) => [d.numero, d]));
      const out = [];
      for (const c of cambios) {
        const d = porNumero.get(String(c.numero || "").toUpperCase());
        if (!d) continue;
        d.fechas = d.fechas || {};
        if (c.estado !== d.estado) d.fechas[c.estado] = ahora;
        d.estado = c.estado;
        d.motivo = c.estado === "Rechazada" ? limpiar(c.motivo, 300) : "";
        d.actualizado = ahora;
        d.por = "panel";
        out.push(d);
      }
      return { resultado: out };
    }, `Panel: ${resumen}`);
    return responder(res, 200, { ok: true, donaciones: listos });
  } catch (e) {
    console.error("[donaciones] estado:", e.message, e.data || "");
    return responder(res, 502, { ok: false, error: e.publico ? e.message : "No se pudo guardar. Intenta de nuevo." });
  }
}

async function comprobante(req, res, q) {
  if (!sesionValida(req)) return responder(res, 401, { ok: false, error: "Tu sesión terminó. Vuelve a escribir la contraseña." });
  const numero = limpiar(q.get("n"), 20).toUpperCase();
  const parte = parseInt(q.get("parte") || "1", 10);
  const { donaciones } = await leer(false);
  const d = donaciones.find((x) => x.numero === numero);
  const id = d && d.comprobante && d.comprobante.partes && d.comprobante.partes[parte - 1];
  if (!id) return responder(res, 404, { ok: false, error: "No encontramos ese comprobante." });
  try {
    const blob = await gh(`/repos/${REPO}/git/blobs/${id}`);
    const buf = Buffer.from(String(blob.content || "").replace(/\s/g, ""), "base64");
    res.statusCode = 200;
    res.setHeader("Content-Type", d.comprobante.tipo || "application/octet-stream");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    res.setHeader("X-Partes", String(d.comprobante.partes.length));
    res.setHeader("Content-Disposition", `inline; filename="${numero}.${d.comprobante.ext || "bin"}${parte > 1 ? ".parte" + parte : ""}"`);
    return res.end(buf);
  } catch (e) {
    console.error("[donaciones] comprobante:", e.message);
    return responder(res, 502, { ok: false, error: "No se pudo abrir el comprobante." });
  }
}

module.exports = async (req, res) => {
  const q = new URL(req.url, "http://x").searchParams;
  const accion = q.get("accion") || "";
  try {
    if (req.method === "POST") {
      if (accion === "subir") return await subir(req, res);
      if (accion === "registrar") return await registrar(req, res);
      if (accion === "consultar") return await consultar(req, res);
      if (accion === "entrar") return await entrar(req, res);
      if (accion === "estado") return await estado(req, res);
    } else if (req.method === "GET") {
      if (accion === "lista") return await lista(req, res);
      if (accion === "comprobante") return await comprobante(req, res, q);
      if (accion === "config") return responder(res, 200, { ok: true, precio: PRECIO, conectado: !!process.env.PEDIDOS_TOKEN, panel: !!process.env.DONACIONES_CLAVE });
    }
    return responder(res, 404, { ok: false, error: "Ruta no encontrada." });
  } catch (e) {
    console.error("[donaciones]", accion, e.message, e.data || "");
    return responder(res, 502, { ok: false, error: "Ocurrió un error. Intenta de nuevo en un momento." });
  }
};
