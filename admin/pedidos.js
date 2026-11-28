/* Panel de pedidos · Biblioteca del Barrio (Campaña Navidad 2026)
   Usa el mismo inicio de sesión de GitHub que el panel /admin. Los datos vienen de /api/pedidos. */
(function () {
  "use strict";
  var API = "/api/pedidos";
  var SITE = location.hostname === "localhost" || location.hostname === "127.0.0.1" ? location.origin : "https://www.nuestrosorigenes.cl";
  var TRACK = SITE + "/seguimiento?c=";
  var ESTADOS = ["Pendiente de pago", "Comprado", "Enviado", "Entregado", "Anulado"];
  var CONF = ["Comprado", "Enviado", "Entregado"];
  var ZONA = "America/Santiago";
  var META = 5183;

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var money = function (n) { return "$" + Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
  var num = function (n) { return Number(n || 0).toLocaleString("es-CL"); };
  var fmt = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  var fmtCorto = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, day: "numeric", month: "short" });
  function fecha(iso) { var d = new Date(iso); return iso && !isNaN(d) ? fmt.format(d).replace(",", "") : ""; }
  function fechaCorta(iso) { var d = new Date(iso); return iso && !isNaN(d) ? fmtCorto.format(d) : ""; }
  // Partes de la fecha en hora de Chile (para Excel y para agrupar por día)
  var partsFmt = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  function partes(iso) {
    var o = {}; partsFmt.formatToParts(new Date(iso)).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, dia: o.year + "-" + o.month + "-" + o.day };
  }
  function serialExcel(iso) { // fecha de Excel en hora de Chile
    if (!iso || isNaN(new Date(iso))) return "";
    var p = partes(iso); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) / 86400000 + 25569;
  }

  /* ---------------- sesión ---------------- */
  function token() {
    try { var t = sessionStorage.getItem("pedidos-token"); if (t) return t; } catch (e) {}
    try { var u = JSON.parse(localStorage.getItem("decap-cms-user") || "null"); if (u && (u.token || u.access_token)) return u.token || u.access_token; } catch (e) {}
    return "";
  }
  function login() {
    var w = 620, h = 720;
    var pop = window.open("/api/auth?provider=github&site_id=" + encodeURIComponent(location.host) + "&scope=repo", "pedidos-login",
      "width=" + w + ",height=" + h + ",left=" + Math.max(0, (screen.width - w) / 2) + ",top=" + Math.max(0, (screen.height - h) / 2));
    function onMsg(e) {
      if (e.origin !== location.origin || typeof e.data !== "string") return;
      if (e.data === "authorizing:github") { e.source.postMessage("authorizing:github", e.origin); return; }
      var m = /^authorization:github:(success|error):(.*)$/.exec(e.data);
      if (!m) return;
      window.removeEventListener("message", onMsg);
      try { var data = JSON.parse(m[2]); } catch (x) { data = {}; }
      if (m[1] === "success" && data.token) { try { sessionStorage.setItem("pedidos-token", data.token); } catch (x) {} cargar(); }
      else gate("No se pudo iniciar sesión", "<p>" + esc(data.message || "Inténtalo de nuevo.") + "</p>", true);
      if (pop) try { pop.close(); } catch (x) {}
    }
    window.addEventListener("message", onMsg);
  }
  function propio() { try { return !!sessionStorage.getItem("pedidos-token"); } catch (e) { return false; } }
  function salir() {
    try { sessionStorage.removeItem("pedidos-token"); } catch (e) {}
    location.href = "/admin/";
  }

  /* ---------------- API ---------------- */
  function api(q, body) {
    var opts = { headers: { Authorization: "Bearer " + token() }, cache: "no-store" };
    if (body) { opts.method = "POST"; opts.body = JSON.stringify(body); opts.headers["Content-Type"] = "text/plain;charset=UTF-8"; }
    return fetch(API + q, opts).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "Respuesta no válida (" + r.status + ")" }; })
        .then(function (d) { d._status = r.status; return d; });
    });
  }

  /* ---------------- estado de la página ---------------- */
  var DATA = [], porCodigo = {}, sel = {}, ultimo = null;

  function gate(titulo, html, conLogin) {
    $("#panel").hidden = true;
    var g = $("#gate"); g.hidden = false;
    g.innerHTML = '<h1>' + esc(titulo) + '</h1>' + (html || "") +
      (conLogin ? '<button class="btn btn--y" type="button" id="loginBtn">Iniciar sesión con GitHub</button>' : "");
    var b = $("#loginBtn"); if (b) b.addEventListener("click", login);
  }

  function cargar(silencioso) {
    if (!token()) {
      gate("Pedidos de libros", "<p>Entra con la misma cuenta de GitHub que usas en el panel del sitio.</p>", true);
      return Promise.resolve();
    }
    if (!silencioso && !DATA.length) { $("#gate").hidden = false; $("#gate").innerHTML = '<p><span class="spin"></span> Cargando pedidos…</p>'; }
    $("#refresh").disabled = true;
    return api("?accion=lista").then(function (d) {
      $("#refresh").disabled = false;
      if (d.sinConfig) {
        gate("Falta conectar el sistema de pedidos",
          "<p>El sitio aún no tiene dónde guardar los pedidos. Mientras tanto, las compras llegan por WhatsApp.</p>" +
          "<ol><li>Crea el repositorio privado <b>ong-pedidos</b> en GitHub.</li><li>Crea un token con permiso <b>Contents: Read and write</b> solo para ese repositorio.</li>" +
          "<li>En Vercel → proyecto → Settings → Environment Variables, agrega <b>PEDIDOS_TOKEN</b> con ese token y vuelve a publicar.</li></ol>" +
          "<p>Los pasos detallados están en <code>tools/biblioteca/INSTRUCCIONES.md</code>.</p>");
        return;
      }
      if (d._status === 401) {
        try { sessionStorage.removeItem("pedidos-token"); } catch (e) {}
        gate("No tienes acceso", "<p>" + esc(d.error || "") + " Entra con la cuenta que publica en el panel del sitio.</p>", true);
        return;
      }
      if (!d.ok) { if (DATA.length) toast(d.error || "No se pudo actualizar", true); else gate("No se pudieron cargar los pedidos", "<p>" + esc(d.error || "") + "</p>"); return; }
      DATA = (d.pedidos || []).slice().sort(function (a, b) { return a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0; });
      porCodigo = {}; DATA.forEach(function (p) { porCodigo[p.codigo] = p; });
      Object.keys(sel).forEach(function (c) { if (!porCodigo[c]) delete sel[c]; });
      ultimo = new Date();
      var who = $("#who"); who.hidden = false;
      who.innerHTML = "Sesión: <b>" + esc(d.usuario) + "</b>" + (propio() ? ' <button type="button" id="logout">Salir</button>' : "");
      var lo = $("#logout"); if (lo) lo.addEventListener("click", salir);
      $("#gate").hidden = true; $("#panel").hidden = false;
      pintar();
    }).catch(function () {
      $("#refresh").disabled = false;
      if (DATA.length) toast("Sin conexión. Intenta de nuevo.", true);
      else gate("No se pudieron cargar los pedidos", "<p>Revisa tu conexión e inténtalo de nuevo.</p>");
    });
  }

  /* ---------------- pintar ---------------- */
  function filtrados() {
    var q = $("#q").value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    var qd = q.replace(/\D/g, "");
    var fe = $("#fe").value, fp = parseInt($("#fp").value, 10) || 0;
    var desde = fp ? diaClave(Date.now() - (fp - 1) * 86400000) : "";
    return DATA.filter(function (p) {
      if (fe && p.estado !== fe) return false;
      if (desde && partes(p.creado).dia < desde) return false;
      if (!q) return true;
      var h = [p.codigo, p.pedido, p.nombre, p.correo, p.libro, p.comuna, p.residencia].join(" ").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      return h.indexOf(q) >= 0 || (qd.length >= 4 && String(p.telefono || "").replace(/\D/g, "").indexOf(qd) >= 0);
    });
  }
  function diaClave(ms) { return partes(new Date(ms).toISOString()).dia; }
  // Cada registro es UNA compra con "cantidad" libros y un solo código QR (los antiguos, sin cantidad, valen 1).
  function cant(p) { return Math.max(1, parseInt(p && p.cantidad, 10) || 1); }
  function nLibros(n) { return num(n) + (n === 1 ? " libro" : " libros"); }
  var TACHO = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg>';

  function pintarTiles() {
    // Todo se cuenta en LIBROS: una compra de 100 libros suma 100.
    var c = { pend: 0, conf: 0, env: 0, ent: 0, anu: 0, plata: 0, libros: 0 };
    DATA.forEach(function (p) {
      var n = cant(p);
      if (p.estado !== "Anulado") c.libros += n;
      if (p.estado === "Pendiente de pago") c.pend += n;
      if (CONF.indexOf(p.estado) >= 0) { c.conf += n; c.plata += (p.valor || 0) * n; }
      if (p.estado === "Enviado" || p.estado === "Entregado") c.env += n;
      if (p.estado === "Entregado") c.ent += n;
      if (p.estado === "Anulado") c.anu++;
    });
    var pct = Math.min(100, c.conf / META * 100);
    $("#tiles").innerHTML =
      '<div class="tile tile--meta"><span>Meta de la campaña · libros con pago confirmado</span><b>' + num(c.conf) + ' / ' + num(META) + '</b>' +
      '<div class="bar"><i style="width:' + Math.max(pct, c.conf ? 1 : 0) + '%"></i></div><span>' + pct.toLocaleString("es-CL", { maximumFractionDigits: 2 }) + '% de la meta</span></div>' +
      '<div class="tile" style="--c:#E8A400"><b>' + num(c.pend) + '</b><span>Pendientes de pago</span></div>' +
      '<div class="tile" style="--c:var(--yellow)"><b>' + num(c.conf) + '</b><span>Pago confirmado (suman a la meta)</span></div>' +
      '<div class="tile" style="--c:var(--blue)"><b>' + num(c.env) + '</b><span>Enviados</span></div>' +
      '<div class="tile" style="--c:var(--green)"><b>' + num(c.ent) + '</b><span>Entregados en el hogar</span></div>' +
      '<div class="tile" style="--c:var(--ink)"><b>' + money(c.plata) + '</b><span>Recaudado (pagos confirmados)</span></div>';
    $("#sync").textContent = num(DATA.length) + (DATA.length === 1 ? " compra · " : " compras · ") + nLibros(c.libros) +
      (c.anu ? " · " + c.anu + (c.anu === 1 ? " compra anulada" : " compras anuladas") : "") + (ultimo ? " · actualizado " + ultimo.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }) : "");
  }

  function fila(p) {
    var opts = ESTADOS.map(function (e) { return '<option' + (e === p.estado ? " selected" : "") + '>' + e + '</option>'; }).join("");
    var fechas = [p.pago ? "Pago " + fechaCorta(p.pago) : "", p.envio ? "Envío " + fechaCorta(p.envio) : "", p.entrega ? "Entrega " + fechaCorta(p.entrega) : ""].filter(Boolean).join(" · ");
    return '<tr data-c="' + esc(p.codigo) + '"' + (sel[p.codigo] ? ' class="sel"' : "") + '>' +
      '<td class="ck"><input type="checkbox" data-sel' + (sel[p.codigo] ? " checked" : "") + ' aria-label="Seleccionar ' + esc(p.codigo) + '"></td>' +
      '<td class="when" data-l="Fecha">' + esc(fecha(p.creado)) + '</td>' +
      '<td data-l="Código"><span class="code"><a href="' + esc(TRACK + p.codigo) + '" target="_blank" rel="noopener">' + esc(p.codigo) + '</a></span>' + (p.pedido ? '<span class="sub">' + esc(p.pedido) + '</span>' : '') + '</td>' +
      '<td data-l="Libros"><b class="cant">' + esc(nLibros(cant(p))) + '</b>' + esc(p.libro) + '<span class="sub">' + esc([p.color, p.formato].filter(Boolean).join(" · ")) + '</span></td>' +
      '<td data-l="Comprador"><b>' + esc(p.nombre) + '</b><span class="sub">' + esc(p.correo) + '</span><span class="sub">' + esc(p.telefono) + (p.comuna ? " · " + esc(p.comuna) : "") + '</span>' +
        (p.dedicatoria ? '<span class="ded">“' + esc(p.dedicatoria) + '”</span>' : "") + '</td>' +
      '<td data-l="Valor">' + (p.valor ? money(p.valor * cant(p)) + (cant(p) > 1 ? '<span class="sub">' + money(p.valor) + ' c/u</span>' : '') : '<span class="sub">Por confirmar</span>') + '</td>' +
      '<td data-l="Estado"><div class="est" data-e="' + esc(p.estado) + '"><i class="dot" aria-hidden="true"></i><select data-estado aria-label="Estado de ' + esc(p.codigo) + '">' + opts + '</select></div>' +
        (fechas ? '<div class="fechas">' + esc(fechas) + '</div>' : "") + '</td>' +
      '<td data-l="Residencia y notas (internas)"><input class="inp" data-f="residencia" value="' + esc(p.residencia || "") + '" placeholder="Residencia / hogar" maxlength="120" aria-label="Residencia de ' + esc(p.codigo) + '">' +
        '<input class="inp" data-f="notas" value="' + esc(p.notas || "") + '" placeholder="Notas" maxlength="500" aria-label="Notas de ' + esc(p.codigo) + '"></td>' +
      '<td class="acts"><button class="qrb" type="button" data-qr>QR</button>' +
        '<button class="del" type="button" data-del title="Eliminar compra" aria-label="Eliminar la compra ' + esc(p.codigo) + '">' + TACHO + '</button></td></tr>';
  }

  function pintar() {
    pintarTiles();
    var lista = filtrados();
    $("#rows").innerHTML = lista.map(fila).join("");
    $("#empty").hidden = lista.length > 0;
    var vis = lista.map(function (p) { return p.codigo; });
    var all = $("#all");
    all.checked = vis.length > 0 && vis.every(function (c) { return sel[c]; });
    all.indeterminate = !all.checked && vis.some(function (c) { return sel[c]; });
    pintarBulk();
  }
  function pintarBulk() {
    var n = Object.keys(sel).length;
    $("#bulk").hidden = n === 0;
    $("#nsel").textContent = n + (n === 1 ? " seleccionado" : " seleccionados");
  }

  /* ---------------- guardar ---------------- */
  function guardar(cambios, mensaje) {
    cambios.forEach(function (c) { var tr = $('tr[data-c="' + c.codigo + '"]'); if (tr) tr.classList.add("saving"); });
    return api("?accion=actualizar", { cambios: cambios }).then(function (d) {
      if (!d.ok) throw new Error(d.error || "No se pudo guardar");
      (d.pedidos || []).forEach(function (p) {
        porCodigo[p.codigo] = p;
        for (var i = 0; i < DATA.length; i++) if (DATA[i].codigo === p.codigo) DATA[i] = p;
      });
      pintar();
      toast(mensaje || "Guardado");
    }).catch(function (e) {
      toast((e && e.message) || "No se pudo guardar", true);
      pintar(); // vuelve a mostrar el valor guardado
    });
  }

  $("#rows").addEventListener("change", function (e) {
    var tr = e.target.closest("tr[data-c]"); if (!tr) return;
    var codigo = tr.getAttribute("data-c"), p = porCodigo[codigo];
    if (e.target.matches("[data-sel]")) {
      if (e.target.checked) sel[codigo] = 1; else delete sel[codigo];
      tr.classList.toggle("sel", e.target.checked); pintarBulk();
      return;
    }
    if (e.target.matches("[data-estado]")) {
      var est = e.target.value;
      e.target.closest(".est").setAttribute("data-e", est);
      guardar([{ codigo: codigo, estado: est }], codigo + " → " + est);
      return;
    }
    var f = e.target.getAttribute("data-f");
    if (f && p && e.target.value.trim() !== (p[f] || "")) {
      var c = { codigo: codigo }; c[f] = e.target.value.trim();
      guardar([c], f === "residencia" ? "Residencia guardada" : "Nota guardada");
    }
  });
  $("#rows").addEventListener("click", function (e) {
    var b = e.target.closest("[data-qr]");
    if (b) { abrirQR(porCodigo[b.closest("tr").getAttribute("data-c")]); return; }
    var d = e.target.closest("[data-del]");
    if (d) eliminar([d.closest("tr").getAttribute("data-c")]);
  });

  /* ---------------- eliminar (tacho de basura) ---------------- */
  // Quita compras de prueba, duplicadas o descartadas: salen del panel, del Excel y de la meta, y su QR deja de funcionar.
  function eliminar(cods) {
    cods = cods.filter(function (c) { return porCodigo[c]; });
    if (!cods.length) return Promise.resolve();
    var libros = cods.reduce(function (s, c) { return s + cant(porCodigo[c]); }, 0), p = porCodigo[cods[0]];
    var que = cods.length === 1
      ? "la compra " + p.codigo + " de " + p.nombre + " (" + nLibros(cant(p)) + " «" + p.libro + "»)"
      : cods.length + " compras (" + nLibros(libros) + ")";
    if (!confirm("¿Eliminar " + que + "?\n\nSe quita del panel, del Excel y de la meta, y su código QR deja de funcionar.")) return Promise.resolve();
    cods.forEach(function (c) { var tr = $('tr[data-c="' + c + '"]'); if (tr) tr.classList.add("bye"); });
    return api("?accion=eliminar", { codigos: cods }).then(function (d) {
      if (!d.ok) throw new Error(d.error || "No se pudo eliminar");
      var fuera = {}; (d.eliminados || cods).forEach(function (c) { fuera[c] = 1; delete porCodigo[c]; delete sel[c]; });
      DATA = DATA.filter(function (x) { return !fuera[x.codigo]; });
      pintar();
      toast(cods.length === 1 ? "Compra eliminada" : cods.length + " compras eliminadas");
    }).catch(function (e) {
      toast((e && e.message) || "No se pudo eliminar", true);
      pintar();
    });
  }
  $("#all").addEventListener("change", function () {
    var on = this.checked;
    filtrados().forEach(function (p) { if (on) sel[p.codigo] = 1; else delete sel[p.codigo]; });
    pintar();
  });
  $("#bulkX").addEventListener("click", function () { sel = {}; pintar(); });
  $("#bulkDel").addEventListener("click", function () {
    var b = this; b.disabled = true;
    eliminar(Object.keys(sel)).then(function () { b.disabled = false; });
  });
  $("#bulkGo").addEventListener("click", function () {
    var est = $("#bulkE").value, cods = Object.keys(sel);
    if (!cods.length) return;
    var libros = cods.reduce(function (s, c) { return s + cant(porCodigo[c]); }, 0);
    if (!confirm("¿Marcar " + cods.length + (cods.length === 1 ? " compra" : " compras") + " (" + nLibros(libros) + ") como «" + est + "»?")) return;
    var b = this; b.disabled = true;
    guardar(cods.map(function (c) { return { codigo: c, estado: est }; }), cods.length + (cods.length === 1 ? " compra → " : " compras → ") + est).then(function () { b.disabled = false; sel = {}; pintar(); });
  });
  ["#q", "#fe", "#fp"].forEach(function (id) { $(id).addEventListener("input", pintar); });
  $("#refresh").addEventListener("click", function () { cargar(true).then(function () { toast("Pedidos actualizados"); }); });
  // Al volver a la pestaña se traen los pedidos nuevos
  document.addEventListener("visibilitychange", function () { if (!document.hidden && DATA.length && Date.now() - ultimo > 60000) cargar(true); });

  var tt;
  function toast(t, err) {
    var el = $("#toast"); el.textContent = t; el.classList.toggle("err", !!err); el.classList.add("on");
    clearTimeout(tt); tt = setTimeout(function () { el.classList.remove("on"); }, err ? 4200 : 2200);
  }

  /* ---------------- QR ---------------- */
  // QR con la marca de la ONG: /assets/qr-ong.js (el mismo que recibe el comprador)
  function descargarQR(p) {
    window.ongQR.tarjeta(TRACK + p.codigo, p.codigo, p.libro + (p.color ? " · " + p.color : ""), cant(p))
      .toBlob(function (blob) { if (blob) bajar(blob, "compra-" + p.codigo + ".png"); }, "image/png");
  }
  function telWA(t) {
    var d = String(t || "").replace(/\D/g, "");
    if (d.length === 9 && d[0] === "9") d = "56" + d;
    else if (d.length === 8) d = "569" + d;
    return d.length >= 10 ? d : "";
  }
  var actual = null;
  function abrirQR(p) {
    if (!p) return; actual = p;
    var dlg = $("#dlg"), link = TRACK + p.codigo;
    $("#dlg-t").textContent = p.codigo;
    $("#dlg-d").textContent = nLibros(cant(p)) + " «" + p.libro + "»" + (p.color ? " (" + p.color + ")" : "") + " · " + p.nombre + " · " + p.estado;
    window.ongQR.canvas($("#dlg-qr"), link, 10);
    var tel = telWA(p.telefono), wa = $("#dlg-wa");
    wa.hidden = !tel;
    if (tel) wa.href = "https://wa.me/" + tel + "?text=" + encodeURIComponent("Hola " + String(p.nombre).split(" ")[0] + ", gracias por regalar " + (cant(p) === 1 ? "un libro" : nLibros(cant(p))) + " en la Campaña Navidad 2026 de ONG Nuestros Orígenes. Aquí puedes seguir tu compra de «" + p.libro + "» (código " + p.codigo + "): " + link);
    $("#dlg-ver").href = link;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  $("#dlg").addEventListener("click", function (e) { if (e.target === this || e.target.closest("[data-close]")) this.close ? this.close() : this.removeAttribute("open"); });
  $("#dlg-dl").addEventListener("click", function () { if (actual) descargarQR(actual); });
  $("#dlg-copy").addEventListener("click", function () {
    if (!actual) return; var link = TRACK + actual.codigo;
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { toast("Enlace copiado"); }, function () { prompt("Copia el enlace:", link); });
  });

  /* ---------------- Excel (.xlsx) ---------------- */
  // Arma el .xlsx en el navegador, sin librerías: un ZIP sin compresión con el XML de Excel
  // (estilos y colores, celdas combinadas, filtros, encabezados fijos y ajustes de impresión).
  var XLSX = (function () {
    var enc = new TextEncoder();
    var NS = "http://schemas.openxmlformats.org/";
    var tabla = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = tabla[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function zip(files) { // ZIP sin compresión: suficiente para Excel
      var partes = [], central = [], offset = 0;
      files.forEach(function (f) {
        var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
        var lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
        lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
        lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
        partes.push(new Uint8Array(lh.buffer), name, data);
        var ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
        ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
        ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
        ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
        central.push(new Uint8Array(ch.buffer), name);
        offset += 30 + name.length + data.length;
      });
      var cd = central.reduce(function (s, a) { return s + a.length; }, 0);
      var end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
      end.setUint32(12, cd, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
      return new Blob(partes.concat(central, [new Uint8Array(end.buffer)]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    }
    function x(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""); }
    function col(n) { var s = ""; n++; while (n) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
    function abs(ref) { return ref.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2"); } // A4:J20 → $A$4:$J$20

    // Estilos de celda: { b, i, sz, color, font, fill, borde, fmt, h, v, wrap, indent } → índice de cellXfs.
    function Estilos() {
      var fonts = [], borders = [], fmts = [], xfs = [], cache = {};
      var fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
      function add(lista, xml) { var i = lista.indexOf(xml); if (i < 0) { lista.push(xml); i = lista.length - 1; } return i; }
      function lado(n, d) { return d ? "<" + n + ' style="' + d[0] + '"><color rgb="FF' + d[1] + '"/></' + n + ">" : "<" + n + "/>"; }
      function borde(tipo) {
        var fina = ["thin", "DEDCD5"], fuerte = ["medium", "0B0B0C"], d = {};
        if (tipo === "fina" || tipo === "cabecera" || tipo === "total") d = { l: fina, r: fina, t: fina, b: fina };
        if (tipo === "cabecera") d.b = fuerte;
        if (tipo === "total") d.t = fuerte;
        if (tipo === "seccion") d = { b: fuerte };
        return "<border>" + lado("left", d.l) + lado("right", d.r) + lado("top", d.t) + lado("bottom", d.b) + "<diagonal/></border>";
      }
      function id(e) {
        e = e || {};
        var k = JSON.stringify(e);
        if (cache[k] !== undefined) return cache[k];
        var font = add(fonts, "<font>" + (e.b ? "<b/>" : "") + (e.i ? "<i/>" : "") + '<sz val="' + (e.sz || 11) + '"/><color rgb="FF' + (e.color || "1F1F1C") + '"/>' +
          '<name val="' + (e.font || "Calibri") + '"/><family val="' + (e.font === "Consolas" ? 3 : 2) + '"/></font>');
        var fill = e.fill ? add(fills, '<fill><patternFill patternType="solid"><fgColor rgb="FF' + e.fill + '"/><bgColor indexed="64"/></patternFill></fill>') : 0;
        var bor = add(borders, borde(e.borde));
        var fmt = e.fmt ? 164 + add(fmts, e.fmt) : 0;
        xfs.push('<xf numFmtId="' + fmt + '" fontId="' + font + '" fillId="' + fill + '" borderId="' + bor + '" xfId="0"' + (fmt ? ' applyNumberFormat="1"' : "") +
          ' applyFont="1"' + (fill ? ' applyFill="1"' : "") + ' applyBorder="1" applyAlignment="1"><alignment' + (e.h ? ' horizontal="' + e.h + '"' : "") +
          ' vertical="' + (e.v || "center") + '"' + (e.wrap ? ' wrapText="1"' : "") + (e.indent ? ' indent="' + e.indent + '"' : "") + "/></xf>");
        return (cache[k] = xfs.length - 1);
      }
      id({}); // índice 0: estilo normal
      function xml() {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="' + NS + 'spreadsheetml/2006/main">' +
          (fmts.length ? '<numFmts count="' + fmts.length + '">' + fmts.map(function (f, i) { return '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + x(f) + '"/>'; }).join("") + "</numFmts>" : "") +
          '<fonts count="' + fonts.length + '">' + fonts.join("") + "</fonts>" +
          '<fills count="' + fills.length + '">' + fills.join("") + "</fills>" +
          '<borders count="' + borders.length + '">' + borders.join("") + "</borders>" +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="' + xfs.length + '">' + xfs.join("") + "</cellXfs>" +
          '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
      }
      return { id: id, xml: xml };
    }

    // h: { nombre, color, anchos, filas, combinar, filtro, fijar: { filas, cols }, titulos (fila que se repite al imprimir), vertical }
    // Cada fila es una lista de celdas o { alto, c: [celdas] }; cada celda es un valor o { v, s: estilo }.
    function hoja(h, est, n) {
      var fy = (h.fijar && h.fijar.filas) || 0, fx = (h.fijar && h.fijar.cols) || 0;
      var pane = fy || fx ? "<pane" + (fx ? ' xSplit="' + fx + '"' : "") + (fy ? ' ySplit="' + fy + '"' : "") + ' topLeftCell="' + col(fx) + (fy + 1) +
        '" activePane="' + (fx && fy ? "bottomRight" : fy ? "bottomLeft" : "topRight") + '" state="frozen"/>' : "";
      var filas = h.filas.map(function (f, ri) {
        var celdas = Array.isArray(f) ? f : f.c || [], alto = Array.isArray(f) ? 0 : f.alto, r = ri + 1;
        return '<row r="' + r + '"' + (alto ? ' ht="' + alto + '" customHeight="1"' : "") + ">" + celdas.map(function (v, ci) {
          var s = 0;
          if (v && typeof v === "object") { s = est.id(v.s); v = v.v; }
          var ref = col(ci) + r, sa = s ? ' s="' + s + '"' : "";
          if (v === "" || v == null || (typeof v === "number" && !isFinite(v))) return s ? '<c r="' + ref + '"' + sa + "/>" : "";
          if (typeof v === "number") return '<c r="' + ref + '"' + sa + "><v>" + v + "</v></c>";
          return '<c r="' + ref + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + x(v) + "</t></is></c>";
        }).join("") + "</row>";
      }).join("");
      var comb = h.combinar || [];
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="' + NS + 'spreadsheetml/2006/main">' +
        "<sheetPr>" + (h.color ? '<tabColor rgb="FF' + h.color + '"/>' : "") + '<pageSetUpPr fitToPage="1"/></sheetPr>' +
        '<sheetViews><sheetView workbookViewId="0" showGridLines="0"' + (n === 0 ? ' tabSelected="1"' : "") + ">" + pane + "</sheetView></sheetViews>" +
        '<sheetFormatPr defaultRowHeight="15"/>' +
        "<cols>" + h.anchos.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols>" +
        "<sheetData>" + filas + "</sheetData>" +
        (h.filtro ? '<autoFilter ref="' + h.filtro + '"/>' : "") +
        (comb.length ? '<mergeCells count="' + comb.length + '">' + comb.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join("") + "</mergeCells>" : "") +
        '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>' +
        '<pageSetup orientation="' + (h.vertical ? "portrait" : "landscape") + '" fitToWidth="1" fitToHeight="0"/>' +
        "<headerFooter><oddFooter>" + x("&L&8ONG Nuestros Orígenes · " + h.nombre + "&R&8Página &P de &N") + "</oddFooter></headerFooter>" +
        "</worksheet>";
    }

    function libro(hojas) {
      var est = Estilos();
      var datos = hojas.map(function (h, i) { return hoja(h, est, i); }); // primero las hojas: así quedan registrados sus estilos
      var nombres = [];
      hojas.forEach(function (h, i) {
        var q = "'" + h.nombre.replace(/'/g, "''") + "'!";
        if (h.filtro) nombres.push('<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">' + x(q + abs(h.filtro)) + "</definedName>");
        if (h.titulos) nombres.push('<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">' + x(q + "$" + h.titulos + ":$" + h.titulos) + "</definedName>");
      });
      var files = [
        { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="' + NS + 'package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          hojas.map(function (h, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + "</Types>" },
        { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + NS + 'package/2006/relationships">' +
          '<Relationship Id="rId1" Type="' + NS + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
        { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + NS + 'officeDocument/2006/relationships">' +
          '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
          hojas.map(function (h, i) { return '<sheet name="' + x(h.nombre) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets>" +
          (nombres.length ? "<definedNames>" + nombres.join("") + "</definedNames>" : "") + "</workbook>" },
        { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + NS + 'package/2006/relationships">' +
          hojas.map(function (h, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + NS + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
          '<Relationship Id="rId' + (hojas.length + 1) + '" Type="' + NS + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
        { name: "xl/styles.xml", data: est.xml() }
      ];
      datos.forEach(function (d, i) { files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: d }); });
      return zip(files);
    }
    return { libro: libro, col: col };
  })();

  function bajar(blob, nombre) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  // Colores del Excel (los mismos del panel)
  var K = { tinta: "0B0B0C", gris: "6B6B66", apagado: "8C8C86", suave: "F1F0EB", suave2: "E7E5DE", banda: "F8F7F3", amarillo: "F7D417" };
  // Cada compra está en una etapa. Las cuatro primeras suman el total de libros; las anuladas no se cuentan.
  var ETAPAS = {
    pend:   { estado: "Pendiente de pago", pago: "Pendiente", entrega: "Esperando pago", fill: "FCE3A6", color: "7A4B00" },
    porEnv: { estado: "Comprado",          pago: "Pagado",    entrega: "Por enviar",     fill: "FDF0A6", color: "5C4B00" },
    env:    { estado: "Enviado",           pago: "Pagado",    entrega: "Enviado",        fill: "D3E0FA", color: "123E9C" },
    ent:    { estado: "Entregado",         pago: "Pagado",    entrega: "Entregado",      fill: "00A651", color: "FFFFFF" },
    anu:    { estado: "Anulado",           pago: "Anulado",   entrega: "—",              fill: "FAD4D2", color: "A30D08" }
  };
  var PAGADO = { fill: "C9EED8", color: "00632F" }, ESPERA = { fill: "EFEEE9", color: "6B6B66" };
  // La celda "Color" se pinta del color del libro
  var TONOS = { rojo: ["E3120B", "FFFFFF"], amarillo: ["F7D417", "1F1F1C"], azul: ["1D5BD8", "FFFFFF"], celeste: ["9CC9F5", "0B2E55"],
    verde: ["00A651", "FFFFFF"], naranjo: ["F28C28", "FFFFFF"], naranja: ["F28C28", "FFFFFF"], rosado: ["F4A6C6", "5A1030"], rosa: ["F4A6C6", "5A1030"],
    fucsia: ["D6157E", "FFFFFF"], morado: ["7B3FA0", "FFFFFF"], violeta: ["7B3FA0", "FFFFFF"], lila: ["C8A8E9", "3A1F5C"], negro: ["1F1F1C", "FFFFFF"],
    blanco: ["FFFFFF", "1F1F1C"], gris: ["A3A39D", "1F1F1C"], cafe: ["7A4A2A", "FFFFFF"], marron: ["7A4A2A", "FFFFFF"], dorado: ["D4AF37", "1F1F1C"],
    plateado: ["C9CCD1", "1F1F1C"], beige: ["E8DCC2", "1F1F1C"], turquesa: ["1FB5AD", "FFFFFF"] };
  function etapa(p) {
    return p.estado === "Anulado" ? "anu" : p.estado === "Comprado" ? "porEnv" : p.estado === "Enviado" ? "env" : p.estado === "Entregado" ? "ent" : "pend";
  }
  function tono(nombre) {
    var k = String(nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().split(/\s+/)[0];
    return TONOS[k] || null;
  }

  // Excel con 4 hojas, con colores y filtros en los encabezados:
  //   1. "Pedidos" (se abre primero): una fila por compra con N°, fecha, nombre, contacto, libro, color, cantidad,
  //      estado de pago (Pendiente / Pagado / Anulado), entrega (Esperando pago / Por enviar / Enviado / Entregado) y código.
  //   2. "Resumen": totales, avance de la meta y libros por título y color.
  //   3. "Por día": compras y libros de cada día.
  //   4. "Detalle": todos los datos guardados de cada compra (fechas, comuna, residencia, notas…).
  // El Excel completo trae TODAS las compras guardadas desde la primera: nada se borra por antigüedad.
  // Las anuladas aparecen (en rojo) pero no se suman en los totales.
  function excel(dias) {
    var porFecha = function (a, b) { return a.creado < b.creado ? -1 : a.creado > b.creado ? 1 : 0; };
    var todas = DATA.slice().sort(porFecha);
    var numero = {}; todas.forEach(function (p, i) { numero[p.codigo] = i + 1; }); // N°: orden de llegada desde la primera compra
    var desde = dias ? diaClave(Date.now() - (dias - 1) * 86400000) : "";
    var lista = todas.filter(function (p) { return !desde || partes(p.creado).dia >= desde; });
    if (!lista.length) { toast(dias ? "No hay compras en los últimos " + dias + " días" : "Aún no hay compras", true); return; }

    // Totales en libros (salvo "compras" y "anu", que cuentan compras)
    function cuenta() { return { compras: 0, libros: 0, pend: 0, porEnv: 0, env: 0, ent: 0, pagados: 0, plata: 0, anu: 0 }; }
    function sumar(r, p) {
      var e = etapa(p), n = cant(p);
      if (e === "anu") { r.anu++; return; }
      r.compras++; r.libros += n; r[e] += n;
      if (e !== "pend") { r.pagados += n; r.plata += (p.valor || 0) * n; }
    }
    var tot = cuenta(); lista.forEach(function (p) { sumar(tot, p); });
    var conValor = lista.some(function (p) { return (p.valor || 0) > 0; });
    var plural = function (n, uno, varios) { return num(n) + " " + (n === 1 ? uno : varios); };
    var periodo = dias ? "Compras de los últimos " + dias + " días (desde el " + desde.split("-").reverse().join("-") + ")" : "Todas las compras desde el inicio";
    var pie = "ONG Nuestros Orígenes · Descargado el " + fecha(new Date().toISOString()) + " · " + periodo;

    // Estilos
    var MIL = "#,##0", CERO = '#,##0;-#,##0;"–"', PESOS = '"$"#,##0', FECHA_HORA = "dd-mm-yyyy hh:mm", DIA = "[$-340A]ddd dd-mm-yyyy";
    var ST = {
      titulo: { b: 1, sz: 16, color: "FFFFFF", fill: K.tinta, indent: 1 },
      sub: { i: 1, sz: 10, color: "55554F", fill: K.suave, indent: 1 },
      cab: { b: 1, color: K.tinta, fill: K.amarillo, borde: "cabecera", h: "center", wrap: 1 },
      seccion: { b: 1, sz: 12, color: K.tinta, borde: "seccion" },
      total: { b: 1, fill: K.suave2, borde: "total" },
      granTotal: { b: 1, color: "FFFFFF", fill: K.tinta, borde: "total" },
      nota: { i: 1, sz: 9, color: K.gris, indent: 1 }
    };
    function S() { return Object.assign.apply(null, [{}].concat([].slice.call(arguments))); }
    // Celda de tabla: bordes finos, franjas alternadas y texto gris en las compras anuladas
    function td(fila, extra) {
      var e = { borde: "fina" };
      if (fila.banda) e.fill = K.banda;
      if (fila.anulada) e.color = K.apagado;
      return S(e, extra);
    }
    function chip(c) { return { b: 1, h: "center", fill: c.fill, color: c.color, borde: "fina" }; }
    function celdaColor(nombre, fila) {
      var t = tono(nombre);
      return t ? { v: nombre, s: { b: 1, h: "center", fill: t[0], color: t[1], borde: "fina" } } : { v: nombre || "", s: td(fila, { h: "center" }) };
    }
    function cabecera(cols) { // [texto, etapa (para pintar el encabezado de su color)]
      return { alto: 30, c: cols.map(function (h) { return { v: h[0], s: h[1] ? S(ST.cab, { fill: h[1].fill, color: h[1].color }) : ST.cab }; }) };
    }
    function lineas(t, ancho) { return String(t || "").split("\n").reduce(function (s, l) { return s + Math.max(1, Math.ceil(l.length / ancho)); }, 0); }
    function alto(n) { return Math.max(20, n * 15 + 6); }
    function inicio(titulo, texto) { // filas 1 a 3: título, subtítulo y un espacio
      return [{ alto: 34, c: [{ v: titulo, s: ST.titulo }] }, { alto: 22, c: [{ v: texto, s: ST.sub }] }, { alto: 8, c: [] }];
    }

    // 1. Pedidos
    var filasP = inicio("Pedidos de libros · Biblioteca del Barrio",
      pie + " · " + nLibros(tot.libros) + ": " + num(tot.pagados) + " pagados y " + num(tot.pend) + " pendientes de pago");
    filasP.push(cabecera([["N°"], ["Fecha"], ["Nombre"], ["Contacto"], ["Libro"], ["Color"], ["Cantidad"], ["Estado\nde pago"], ["Entrega"], ["Código"]]));
    lista.forEach(function (p, i) {
      var e = etapa(p), E = ETAPAS[e], fila = { banda: i % 2 === 1, anulada: e === "anu" };
      var contacto = [p.telefono, p.correo].filter(function (v) { return v; }).join("\n");
      filasP.push({ alto: alto(Math.max(lineas(contacto, 36), lineas(p.libro, 40), lineas(p.nombre, 26))), c: [
        { v: numero[p.codigo] || "", s: td(fila, { h: "center", color: K.gris }) },
        { v: serialExcel(p.creado), s: td(fila, { h: "center", fmt: FECHA_HORA }) },
        { v: p.nombre || "", s: td(fila, { b: 1, wrap: 1 }) },
        { v: contacto, s: td(fila, { wrap: 1 }) },
        { v: p.libro || "", s: td(fila, { wrap: 1 }) },
        celdaColor(p.color, fila),
        { v: cant(p), s: td(fila, { b: 1, h: "center", fmt: MIL }) },
        { v: E.pago, s: chip(e === "pend" || e === "anu" ? E : PAGADO) },
        { v: E.entrega, s: e === "pend" ? chip(ESPERA) : e === "anu" ? td(fila, { h: "center" }) : chip(E) },
        { v: p.codigo || "", s: td(fila, { h: "center", font: "Consolas", sz: 10, color: K.gris }) }
      ]});
    });
    var t = function (v, extra) { return { v: v, s: S(ST.total, extra) }; };
    filasP.push({ alto: 24, c: [t(""), t(""), t("TOTAL", { indent: 1 }),
      t(plural(tot.compras, "compra", "compras") + (tot.anu ? " (sin " + plural(tot.anu, "anulada", "anuladas") + ")" : "")),
      t(""), t(""), t(tot.libros, { h: "center", fmt: MIL }),
      t(num(tot.pagados) + " pagados", { h: "center", color: "00632F" }), t(num(tot.ent) + " entregados", { h: "center", color: "00632F" }), t("")] });

    // 2. Resumen
    var filasR = inicio("Resumen de la campaña", pie), combR = ["A1:H1", "A2:H2"];
    function seccion(texto) {
      var c = [{ v: texto, s: ST.seccion }];
      for (var i = 1; i < 8; i++) c.push({ v: "", s: ST.seccion });
      filasR.push({ alto: 26, c: c });
    }
    function kpi(etiqueta, valor, color, nota, fmt) {
      filasR.push({ alto: 24, c: [
        { v: etiqueta, s: { b: 1, borde: "fina", indent: 1 } }, { v: "", s: { borde: "fina" } },
        { v: valor, s: S({ b: 1, sz: 12, h: "center", borde: "fina", fmt: fmt || MIL }, color ? { fill: color.fill, color: color.color } : {}) },
        { v: nota || "", s: ST.nota }
      ]});
      var r = filasR.length;
      combR.push("A" + r + ":B" + r, "D" + r + ":H" + r);
    }
    seccion("En números");
    kpi("Compras", tot.compras, null, "Sin contar las anuladas");
    kpi("Libros comprados", tot.libros, { fill: K.amarillo, color: K.tinta }, "Todos los libros de esas compras");
    kpi("Libros con pago confirmado", tot.pagados, PAGADO, "Comprado + enviado + entregado");
    kpi("Pendientes de pago", tot.pend, ETAPAS.pend, "Falta confirmar el pago");
    kpi("Pagados, por enviar", tot.porEnv, ETAPAS.porEnv, "Ya pagados, todavía sin enviar");
    kpi("Enviados", tot.env, ETAPAS.env, "En camino");
    kpi("Entregados", tot.ent, ETAPAS.ent, "Ya llegaron a su destino");
    kpi("Compras anuladas", tot.anu, ETAPAS.anu, "No se suman en ningún total");
    if (!dias) kpi("Avance de la meta", tot.pagados / META, { fill: "00A651", color: "FFFFFF" }, num(tot.pagados) + " de " + num(META) + " libros con pago confirmado", "0.0%");
    if (conValor) kpi("Recaudado", tot.plata, PAGADO, "Libros con pago confirmado × valor de cada libro", PESOS);
    filasR.push({ alto: 12, c: [] });
    seccion("Libros por título y color");
    filasR.push(cabecera([["Libro"], ["Color"], ["Compras"], ["Libros"], ["Pendientes de pago", ETAPAS.pend], ["Por enviar", ETAPAS.porEnv], ["Enviados", ETAPAS.env], ["Entregados", ETAPAS.ent]]));
    var porLibro = {};
    lista.forEach(function (p) {
      var L = porLibro[p.libro || "(sin título)"] || (porLibro[p.libro || "(sin título)"] = { total: cuenta(), colores: {} });
      var k = p.color || "";
      sumar(L.total, p); sumar(L.colores[k] || (L.colores[k] = cuenta()), p);
    });
    // tipo: "" fila de un libro/color, "libro" total del libro, "total" total general
    function filaLibro(libro, color, r, tipo, i) {
      var fila = { banda: i % 2 === 1 }, base = tipo === "total" ? ST.granTotal : tipo === "libro" ? ST.total : td(fila, {});
      var n = function (v, et, negrita) {
        var e = S(base, { h: "center", fmt: CERO });
        if (negrita) e.b = 1;
        if (!tipo && et && v > 0) { e.fill = et.fill; e.color = et.color; e.b = 1; }
        return { v: v, s: e };
      };
      return { alto: alto(lineas(libro, 34)), c: [
        { v: libro, s: S(base, { wrap: 1 }) },
        tipo || !color ? { v: color || "", s: S(base, { h: "center" }) } : celdaColor(color, fila),
        n(r.compras), n(r.libros, null, true), n(r.pend, ETAPAS.pend), n(r.porEnv, ETAPAS.porEnv), n(r.env, ETAPAS.env), n(r.ent, ETAPAS.ent)
      ]};
    }
    var iL = 0;
    Object.keys(porLibro).sort(function (a, b) { return porLibro[b].total.libros - porLibro[a].total.libros || a.localeCompare(b, "es"); }).forEach(function (titulo) {
      var L = porLibro[titulo];
      if (!L.total.compras) return; // solo compras anuladas
      var cs = Object.keys(L.colores).filter(function (c) { return L.colores[c].compras; }).sort(function (a, b) { return a.localeCompare(b, "es"); });
      if (cs.length === 1) { filasR.push(filaLibro(titulo, cs[0], L.total, "", iL++)); return; }
      cs.forEach(function (c) { filasR.push(filaLibro(titulo, c, L.colores[c], "", iL++)); });
      filasR.push(filaLibro(titulo, "Total del libro", L.total, "libro"));
    });
    filasR.push(filaLibro("TOTAL", "", tot, "total"));

    // 3. Por día
    var filasD = inicio("Compras por día", pie);
    filasD.push(cabecera([["Día"], ["Compras"], ["Libros"], ["Pendientes de pago", ETAPAS.pend], ["Por enviar", ETAPAS.porEnv], ["Enviados", ETAPAS.env], ["Entregados", ETAPAS.ent], ["Anuladas", ETAPAS.anu]]));
    var porDia = {};
    lista.forEach(function (p) { var k = partes(p.creado).dia; sumar(porDia[k] || (porDia[k] = cuenta()), p); });
    Object.keys(porDia).sort().forEach(function (k, i) {
      var r = porDia[k], a = k.split("-"), fila = { banda: i % 2 === 1 };
      var n = function (v, et, negrita) {
        var e = td(fila, { h: "center", fmt: CERO });
        if (negrita) e.b = 1;
        if (et && v > 0) { e.fill = et.fill; e.color = et.color; e.b = 1; }
        return { v: v, s: e };
      };
      filasD.push({ alto: 20, c: [{ v: Date.UTC(+a[0], +a[1] - 1, +a[2]) / 86400000 + 25569, s: td(fila, { fmt: DIA, indent: 1 }) },
        n(r.compras), n(r.libros, null, true), n(r.pend, ETAPAS.pend), n(r.porEnv, ETAPAS.porEnv), n(r.env, ETAPAS.env), n(r.ent, ETAPAS.ent), n(r.anu, ETAPAS.anu)] });
    });
    var g = function (v) { return { v: v, s: S(ST.granTotal, { h: "center", fmt: CERO }) }; };
    filasD.push({ alto: 24, c: [{ v: "TOTAL", s: S(ST.granTotal, { indent: 1 }) }, g(tot.compras), g(tot.libros), g(tot.pend), g(tot.porEnv), g(tot.env), g(tot.ent), g(tot.anu)] });

    // 4. Detalle: todo lo guardado de cada compra (y cualquier dato extra que tengan los registros)
    var CONOCIDOS = ["codigo", "creado", "libro", "color", "formato", "cantidad", "valor", "nombre", "correo", "telefono", "comuna",
      "estado", "pago", "envio", "entrega", "residencia", "notas", "actualizado", "por", "terminos"];
    var extras = [];
    lista.forEach(function (p) { Object.keys(p).forEach(function (k) { if (CONOCIDOS.indexOf(k) < 0 && extras.indexOf(k) < 0) extras.push(k); }); });
    var campo = function (k) { return function (p) { return p[k] == null ? "" : p[k]; }; };
    var fechaDe = function (k) { return function (p) { return serialExcel(p[k]); }; };
    var colsX = [
      ["N°", 6, function (p) { return numero[p.codigo] || ""; }, { h: "center", color: K.gris }],
      ["Fecha de\ncompra", 17, fechaDe("creado"), { h: "center", fmt: FECHA_HORA }],
      ["Código", 17, campo("codigo"), { h: "center", font: "Consolas", sz: 10 }],
      ["Nombre", 26, campo("nombre"), { b: 1, wrap: 1 }],
      ["Correo", 32, campo("correo"), { wrap: 1 }],
      ["Teléfono", 17, campo("telefono")],
      ["Comuna", 16, campo("comuna"), { wrap: 1 }],
      ["Libro", 36, campo("libro"), { wrap: 1 }],
      ["Color", 12, "color"],
      ["Formato", 13, campo("formato"), { h: "center" }],
      ["Cantidad", 13, function (p) { return cant(p); }, { b: 1, h: "center", fmt: MIL }],
      ["Valor c/u", 14, function (p) { return p.valor || 0; }, { fmt: PESOS }],
      ["Total", 13, function (p) { return (p.valor || 0) * cant(p); }, { b: 1, fmt: PESOS }],
      ["Estado", 19, "estado"],
      ["Pago\nconfirmado", 18, fechaDe("pago"), { h: "center", fmt: FECHA_HORA }],
      ["Enviado", 18, fechaDe("envio"), { h: "center", fmt: FECHA_HORA }],
      ["Entregado", 18, fechaDe("entrega"), { h: "center", fmt: FECHA_HORA }],
      ["Residencia / hogar", 26, campo("residencia"), { wrap: 1 }],
      ["Notas internas", 40, campo("notas"), { wrap: 1 }],
      ["Última\nactualización", 18, fechaDe("actualizado"), { h: "center", fmt: FECHA_HORA }],
      ["Actualizado\npor", 16, campo("por")],
      ["Términos\naceptados", 15, campo("terminos"), { h: "center" }]
    ].concat(extras.map(function (k) {
      return [k.charAt(0).toUpperCase() + k.slice(1), 18, function (p) {
        var v = p[k];
        return v == null ? "" : typeof v === "boolean" ? (v ? "Sí" : "No") : typeof v === "object" ? JSON.stringify(v) : v;
      }, { wrap: 1 }];
    }));
    var filasX = inicio("Detalle completo de cada compra", pie + " · Todos los datos guardados");
    filasX.push(cabecera(colsX.map(function (c) { return [c[0]]; })));
    lista.forEach(function (p, i) {
      var e = etapa(p), fila = { banda: i % 2 === 1, anulada: e === "anu" };
      var l = Math.max(lineas(p.notas, 40), lineas(p.libro, 36), lineas(p.residencia, 26), lineas(p.nombre, 26), lineas(p.correo, 32));
      filasX.push({ alto: alto(l), c: colsX.map(function (c) {
        if (c[2] === "color") return celdaColor(p.color, fila);
        if (c[2] === "estado") return { v: p.estado || "", s: chip(ETAPAS[e]) };
        return { v: c[2](p), s: td(fila, c[3] || {}) };
      })});
    });

    var ult = 4 + lista.length, ultX = XLSX.col(colsX.length - 1);
    var blob = XLSX.libro([
      { nombre: "Pedidos", color: K.amarillo, anchos: [7, 17, 28, 36, 40, 12, 13, 14, 16, 17], filas: filasP,
        combinar: ["A1:J1", "A2:J2"], filtro: "A4:J" + ult, fijar: { filas: 4 }, titulos: 4 },
      { nombre: "Resumen", color: "00A651", anchos: [36, 15, 11, 11, 14, 12, 12, 12], filas: filasR, combinar: combR, vertical: true },
      { nombre: "Por día", color: "1D5BD8", anchos: [20, 11, 11, 14, 12, 12, 12, 12], filas: filasD,
        combinar: ["A1:H1", "A2:H2"], fijar: { filas: 4 }, titulos: 4, vertical: true },
      { nombre: "Detalle", color: K.gris, anchos: colsX.map(function (c) { return c[1]; }), filas: filasX,
        combinar: ["A1:" + ultX + "1", "A2:" + ultX + "2"], filtro: "A4:" + ultX + ult, fijar: { filas: 4, cols: 4 }, titulos: 4 }
    ]);
    bajar(blob, "pedidos-biblioteca-" + (dias ? "ultimos-" + dias + "-dias-" : "") + diaClave(Date.now()) + ".xlsx");
    toast("Excel descargado: " + plural(lista.length, "compra", "compras") + " · " + nLibros(tot.libros));
  }
  $("#xls7").addEventListener("click", function () { excel(7); });
  $("#xlsAll").addEventListener("click", function () { excel(0); });

  cargar();
})();
