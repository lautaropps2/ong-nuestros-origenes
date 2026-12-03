/* Panel de donaciones · Campaña de verano (admin/donaciones.html)
   Habla con api/donaciones.js. La contraseña vive solo en Vercel (DONACIONES_CLAVE): aquí se pide y se cambia por
   una sesión de 12 horas que se guarda en sessionStorage (se borra al cerrar la pestaña). */
(function(){
  "use strict";
  var API = "/api/donaciones";
  var KEY = "donaciones-token";
  var EXCELJS = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
  var EXCELJS_SRI = "sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz";
  var PRECIO = 24990;
  var ESTADOS = ["Pendiente de verificación", "Verificada", "Rechazada", "Libro comprado", "Entregado a los niños"];
  var VALIDAS = ["Verificada", "Libro comprado", "Entregado a los niños"];
  var PEDIDO_MIN = 10; // la editorial recibe pedidos semanales de 10 o más libros

  function $(s, r){ return (r || document).querySelector(s); }
  function $$(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function miles(n){ return Math.round(n || 0).toLocaleString("es-CL"); }
  function pesos(n){ return "$" + miles(n); }
  function fechaHora(iso){ var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("es-CL", {day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"}); }
  function fecha(ymd){ if(!ymd) return ""; var p = String(ymd).split("-"); return p.length === 3 ? p[2] + "-" + p[1] + "-" + p[0] : ymd; }
  function kb(b){ return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1048576).toLocaleString("es-CL", {maximumFractionDigits: 1}) + " MB"; }
  function ses(v){ try{ if(v === undefined) return sessionStorage.getItem(KEY); if(v === null) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, v); }catch(e){} return null; }
  function toast(t, err){ var el = $("#toast"); el.textContent = t; el.classList.toggle("err", !!err); el.classList.add("on"); clearTimeout(el._t); el._t = setTimeout(function(){ el.classList.remove("on"); }, 3200); }

  var st = { lista: [], q: "", fe: "", sel: new Set() };
  var archivos = {}; // N° → Promise<Blob>

  function api(metodo, accion, cuerpo, extra){
    var h = {}; var tk = ses();
    if(tk) h.Authorization = "Bearer " + tk;
    if(cuerpo) h["Content-Type"] = "application/json";
    return fetch(API + "?accion=" + accion + (extra || ""), { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
      .then(function(r){
        if(r.status === 401 && accion !== "entrar"){ ses(null); login("Tu sesión terminó. Escribe la contraseña de nuevo."); throw new Error("sesión"); }
        return r.json().catch(function(){ return { ok: false, error: "Respuesta inválida (" + r.status + ")" }; });
      });
  }

  /* ---------- entrada ---------- */
  function login(msg){
    $("#panel").hidden = true; $("#salir").hidden = true;
    var g = $("#gate"); g.hidden = false;
    g.innerHTML = '<h1>Panel de donaciones</h1><p>Escribe la contraseña del panel.</p>' +
      '<form class="login" id="loginForm"><label class="sr" for="clave">Contraseña</label>' +
      '<input id="clave" type="password" autocomplete="current-password" placeholder="Contraseña" required>' +
      '<button class="btn" type="submit">Entrar</button><p class="err" role="alert">' + esc(msg || "") + '</p></form>';
    var f = $("#loginForm"), inp = $("#clave");
    inp.focus();
    f.addEventListener("submit", function(e){
      e.preventDefault();
      var b = $("button", f); b.disabled = true; $(".err", f).textContent = "";
      api("POST", "entrar", { clave: inp.value }).then(function(j){
        b.disabled = false;
        if(j.sinClave) return sinClave();
        if(!j.ok){ $(".err", f).textContent = j.error || "No se pudo entrar."; inp.select(); return; }
        ses(j.token); cargar(true);
      }, function(){ b.disabled = false; $(".err", f).textContent = "Sin conexión. Intenta de nuevo."; });
    });
  }
  function sinClave(){
    var g = $("#gate"); g.hidden = false; $("#panel").hidden = true;
    g.innerHTML = '<h1>Falta crear la contraseña del panel</h1>' +
      '<p>La contraseña se guarda en Vercel, nunca en el código del sitio. Hazlo una sola vez:</p>' +
      '<ol><li>Entra a <b>vercel.com</b> → proyecto <b>ong-nuestros-origenes</b> → <b>Settings → Environment Variables</b>.</li>' +
      '<li><b>Key:</b> <code>DONACIONES_CLAVE</code> · <b>Value:</b> la contraseña que quieras (larga, por ejemplo 4 palabras).</li>' +
      '<li>Aprieta <b>Save</b> y luego <b>Deployments → ⋯ → Redeploy</b>.</li>' +
      '<li>Vuelve a esta página y escribe esa contraseña.</li></ol>';
  }
  $("#salir").addEventListener("click", function(){ ses(null); st.lista = []; login("Cerraste la sesión."); });

  /* ---------- datos ---------- */
  function cargar(primera){
    if(primera){ $("#gate").innerHTML = '<p><span class="spin"></span> Cargando donaciones…</p>'; }
    return api("GET", "lista").then(function(j){
      if(!j.ok){ toast(j.error || "No se pudo cargar.", true); return; }
      st.lista = (j.donaciones || []).slice().sort(function(a, b){ return a.creado < b.creado ? 1 : -1; });
      $("#gate").hidden = true; $("#panel").hidden = false; $("#salir").hidden = false;
      $("#sync").textContent = "Actualizado " + new Date().toLocaleTimeString("es-CL", {hour: "2-digit", minute: "2-digit"}) + " · " + miles(st.lista.length) + (st.lista.length === 1 ? " donación" : " donaciones");
      render();
      if(primera) abrirDesdeEnlace();
    }).catch(function(e){ if(e.message !== "sesión") toast("Sin conexión con el servidor.", true); });
  }
  $("#refresh").addEventListener("click", function(){ cargar(); });

  // «Libro · Color» para agrupar el pedido a la editorial (las donaciones hechas desde /donar no traen libro).
  function libroDe(d){ return d.libro ? d.libro + (d.color ? " · " + d.color : "") : "Sin libro elegido"; }
  function desglose(obj){
    return Object.keys(obj).sort(function(a, b){ return obj[b] - obj[a] || (a < b ? -1 : 1); }).map(function(k){ return [k, obj[k]]; });
  }

  function totales(){
    var t = { recaudado: 0, libros: 0, porPedir: 0, porPedirN: 0, pedirPor: {}, comprados: 0, entregados: 0, pend: 0, pendMonto: 0, rech: 0 };
    st.lista.forEach(function(d){
      var libros = +d.libros || 0;
      if(VALIDAS.indexOf(d.estado) >= 0){ t.recaudado += +d.monto || 0; t.libros += libros; }
      if(d.estado === "Verificada"){
        t.porPedir += libros; t.porPedirN++;
        if(libros){ var k = libroDe(d); t.pedirPor[k] = (t.pedirPor[k] || 0) + libros; }
      }
      if(d.estado === "Libro comprado" || d.estado === "Entregado a los niños") t.comprados += libros;
      if(d.estado === "Entregado a los niños") t.entregados += libros;
      if(d.estado === "Pendiente de verificación"){ t.pend++; t.pendMonto += +d.monto || 0; }
      if(d.estado === "Rechazada") t.rech++;
    });
    return t;
  }

  function render(){
    var t = totales();
    var faltan = Math.max(0, PEDIDO_MIN - t.porPedir);
    $("#tiles").innerHTML =
      '<div class="tile tile--big"><span>Total recaudado (verificado)</span><b>' + pesos(t.recaudado) + '</b><small>Suma de donaciones verificadas</small></div>' +
      '<div class="tile" style="--c:var(--blue)"><span>Libros financiados</span><b>' + miles(t.libros) + '</b><small>1 libro + taller por cada $24.990</small></div>' +
      '<div class="tile tile--pedir' + (t.porPedir >= PEDIDO_MIN ? " ok" : "") + '"><span>Libros pendientes de pedir</span><b>' + miles(t.porPedir) + '</b><small>' +
        (t.porPedir >= PEDIDO_MIN ? '<em>Listo para el pedido semanal (10 o más).</em>' : t.porPedir ? 'Faltan ' + miles(faltan) + ' para un pedido de 10.' : 'Aparecen al marcar donaciones «Verificada».') + '</small>' +
        (t.porPedir ? '<ul class="desg">' + desglose(t.pedirPor).map(function(x){ return '<li><span>' + esc(x[0]) + '</span><b>' + miles(x[1]) + '</b></li>'; }).join("") + '</ul>' : '') + '</div>' +
      '<div class="tile" style="--c:#E8A400"><span>Por verificar</span><b>' + miles(t.pend) + '</b><small>' + pesos(t.pendMonto) + ' declarados</small></div>' +
      '<div class="tile" style="--c:var(--violet)"><span>Libros comprados</span><b>' + miles(t.comprados) + '</b><small>' + miles(t.entregados) + ' entregados a los niños</small></div>' +
      '<div class="tile" style="--c:var(--red)"><span>Rechazadas</span><b>' + miles(t.rech) + '</b><small>No suman en los totales</small></div>';

    var q = st.q.toLowerCase().trim();
    var vis = st.lista.filter(function(d){
      if(st.fe && d.estado !== st.fe) return false;
      if(!q) return true;
      return [d.numero, d.nombre, d.email, d.telefono, d.libro, d.color].join(" ").toLowerCase().indexOf(q) >= 0;
    });
    $("#rows").innerHTML = vis.map(fila).join("");
    $("#empty").hidden = vis.length > 0;
    $("#all").checked = vis.length > 0 && vis.every(function(d){ return st.sel.has(d.numero); });
    bulk();
  }

  function fila(d){
    var exc = (+d.monto || 0) - (+d.montoEsperado || 0);
    var c = d.comprobante || {};
    var opciones = ESTADOS.map(function(e){ return '<option' + (e === d.estado ? " selected" : "") + '>' + esc(e) + '</option>'; }).join("");
    return '<tr data-n="' + esc(d.numero) + '"' + (st.sel.has(d.numero) ? ' class="sel"' : '') + '>' +
      '<td class="ck"><input type="checkbox" data-sel' + (st.sel.has(d.numero) ? " checked" : "") + ' aria-label="Seleccionar ' + esc(d.numero) + '"></td>' +
      '<td data-l="N° y fecha"><span class="code">' + esc(d.numero) + '</span><span class="sub">' + esc(fechaHora(d.creado)) + '</span></td>' +
      '<td data-l="Donante"><b>' + esc(d.nombre) + '</b><span class="sub"><a href="mailto:' + esc(d.email) + '">' + esc(d.email) + '</a></span>' + (d.telefono ? '<span class="sub">' + esc(d.telefono) + '</span>' : '') + '</td>' +
      '<td data-l="Libro y cantidad">' + (d.libro ? '<span class="libro">' + esc(d.libro) + (d.color ? ' <i class="color">' + esc(d.color) + '</i>' : '') + '</span>' : '<span class="sub">Sin libro elegido (desde /donar)</span>') +
        '<b class="cant">' + miles(d.cantidad) + (d.cantidad === 1 ? " niño" : " niños") + '</b>' +
        '<span class="sub' + (d.libros < d.cantidad ? " warn" : "") + '">' + miles(d.libros) + (d.libros === 1 ? " libro financiado" : " libros financiados") + '</span></td>' +
      '<td data-l="Monto"><span class="money">' + pesos(d.monto) + '</span><span class="sub">esperado ' + pesos(d.montoEsperado) + '</span>' +
        (exc < 0 ? '<span class="sub warn">' + pesos(-exc) + ' menos de lo esperado</span>' : exc > 0 ? '<span class="sub plus">+' + pesos(exc) + ' para el taller</span>' : '') + '</td>' +
      '<td data-l="Transferencia">' + esc(fecha(d.fechaTransferencia)) + '</td>' +
      '<td data-l="Comprobante">' + (c.partes && c.partes.length ? '<button class="comp" type="button" data-ver><i class="' + (c.ext === "pdf" ? "pdf" : "") + '">' + esc((c.ext || "").toUpperCase()) + '</i>Ver · ' + esc(kb(c.bytes || 0)) + '</button>' : '—') + '</td>' +
      '<td data-l="Estado"><div class="est" data-e="' + esc(d.estado) + '"><span class="dot"></span><select data-estado aria-label="Estado de ' + esc(d.numero) + '">' + opciones + '</select></div>' +
        (d.estado === "Rechazada" ? '<span class="motivo">Motivo: ' + esc(d.motivo || "—") + '<button type="button" data-motivo>editar</button></span>' : '') + '</td>' +
      '</tr>';
  }

  function porNumero(n){ for(var i = 0; i < st.lista.length; i++) if(st.lista[i].numero === n) return st.lista[i]; return null; }

  /* ---------- cambiar estado ---------- */
  // Pide el motivo del rechazo. Responde al apretar «Rechazar» (no espera el evento "close" del diálogo).
  var motivoFin = null;
  function pedirMotivo(texto, actual){
    if(motivoFin) motivoFin(null);
    return new Promise(function(ok){
      var dlg = $("#rechazo"), m = $("#rechazo-m");
      $("#rechazo-p").textContent = texto;
      m.value = actual || "";
      motivoFin = function(v){ motivoFin = null; ok(v); };
      dlg.showModal(); m.focus();
    });
  }
  function cancelarMotivo(){ if(motivoFin) motivoFin(null); }
  $("#rechazoForm").addEventListener("submit", function(e){
    e.preventDefault();
    var v = $("#rechazo-m").value.trim();
    if(v.length < 3){ $("#rechazo-m").focus(); toast("Escribe el motivo (para el donante).", true); return; }
    var fin = motivoFin;
    $("#rechazo").close();
    if(fin) fin(v);
  });
  $("#rechazo").addEventListener("close", cancelarMotivo);

  function guardar(cambios){
    var filas = cambios.map(function(c){ return $('tr[data-n="' + c.numero + '"]'); }).filter(Boolean);
    filas.forEach(function(f){ f.classList.add("saving"); });
    return api("POST", "estado", { cambios: cambios }).then(function(j){
      if(!j.ok){ toast(j.error || "No se pudo guardar.", true); render(); return false; }
      (j.donaciones || []).forEach(function(n){ var d = porNumero(n.numero); if(d) Object.assign(d, n); });
      render();
      toast(cambios.length === 1 ? cambios[0].numero + " → " + cambios[0].estado : miles(cambios.length) + " donaciones → " + cambios[0].estado);
      return true;
    }).catch(function(e){ if(e.message !== "sesión") toast("Sin conexión. No se guardó.", true); render(); return false; });
  }

  function cambiarEstado(numero, estado){
    var d = porNumero(numero); if(!d) return Promise.resolve(false);
    if(estado === "Rechazada"){
      return pedirMotivo("Motivo para " + numero + " (" + d.nombre + "). El donante lo verá al consultar su donación.", d.estado === "Rechazada" ? d.motivo : "").then(function(m){
        if(!m){ render(); return false; }
        return guardar([{ numero: numero, estado: estado, motivo: m }]);
      });
    }
    return guardar([{ numero: numero, estado: estado }]);
  }

  $("#rows").addEventListener("change", function(e){
    var tr = e.target.closest("tr"); if(!tr) return;
    var n = tr.getAttribute("data-n");
    if(e.target.matches("[data-estado]")) cambiarEstado(n, e.target.value);
    if(e.target.matches("[data-sel]")){ if(e.target.checked) st.sel.add(n); else st.sel.delete(n); tr.classList.toggle("sel", e.target.checked); bulk(); }
  });
  $("#rows").addEventListener("click", function(e){
    var tr = e.target.closest("tr"); if(!tr) return;
    var n = tr.getAttribute("data-n");
    if(e.target.closest("[data-ver]")) ver(n);
    if(e.target.closest("[data-motivo]")) cambiarEstado(n, "Rechazada");
  });
  $("#all").addEventListener("change", function(){
    var on = this.checked;
    $$("#rows tr").forEach(function(tr){ var n = tr.getAttribute("data-n"); if(on) st.sel.add(n); else st.sel.delete(n); });
    render();
  });
  $("#q").addEventListener("input", function(){ st.q = this.value; render(); });
  $("#fe").addEventListener("change", function(){ st.fe = this.value; render(); });
  $("#selPedir").addEventListener("click", function(){
    st.sel = new Set(st.lista.filter(function(d){ return d.estado === "Verificada"; }).map(function(d){ return d.numero; }));
    st.fe = "Verificada"; $("#fe").value = "Verificada";
    render();
    var t = totales();
    toast(st.sel.size ? miles(t.porPedir) + " libros por pedir. Cuando hagas el pedido, márcalas «Libro comprado»." : "No hay donaciones verificadas por pedir.");
    if(st.sel.size) $("#bulkE").value = "Libro comprado";
  });

  function bulk(){
    var n = st.sel.size;
    $("#bulk").hidden = !n;
    var libros = 0; st.sel.forEach(function(x){ var d = porNumero(x); if(d) libros += +d.libros || 0; });
    $("#bulkN").textContent = miles(n) + (n === 1 ? " seleccionada" : " seleccionadas") + " · " + miles(libros) + (libros === 1 ? " libro" : " libros");
  }
  $("#bulkX").addEventListener("click", function(){ st.sel.clear(); render(); });
  $("#bulkGo").addEventListener("click", function(){
    var e = $("#bulkE").value; if(!e){ toast("Elige el nuevo estado.", true); return; }
    var nums = Array.from(st.sel);
    var hacer = e === "Rechazada"
      ? pedirMotivo("Motivo para las " + nums.length + " donaciones seleccionadas.").then(function(m){ return m ? nums.map(function(n){ return { numero: n, estado: e, motivo: m }; }) : null; })
      : Promise.resolve(nums.map(function(n){ return { numero: n, estado: e }; }));
    hacer.then(function(c){ if(c && c.length) guardar(c).then(function(ok){ if(ok){ st.sel.clear(); $("#bulkE").value = ""; render(); } }); });
  });

  /* ---------- comprobantes (solo con sesión) ---------- */
  function obtener(d){
    if(archivos[d.numero]) return archivos[d.numero];
    var c = d.comprobante || {}, n = (c.partes || []).length, partes = [];
    function una(i){
      if(i > n) return new Blob(partes, { type: c.tipo || "application/octet-stream" });
      return fetch(API + "?accion=comprobante&n=" + encodeURIComponent(d.numero) + "&parte=" + i, { headers: { Authorization: "Bearer " + ses() } })
        .then(function(r){
          if(r.status === 401){ ses(null); login("Tu sesión terminó. Escribe la contraseña de nuevo."); throw new Error("sesión"); }
          if(!r.ok) throw new Error("No se pudo abrir el comprobante (" + r.status + ").");
          return r.arrayBuffer();
        }).then(function(b){ partes.push(b); return una(i + 1); });
    }
    archivos[d.numero] = una(1).catch(function(e){ delete archivos[d.numero]; throw e; });
    return archivos[d.numero];
  }

  var verActual = null, verUrl = null;
  function ver(numero){
    var d = porNumero(numero); if(!d) return;
    verActual = numero;
    var dlg = $("#ver"), box = $("#ver-box"), c = d.comprobante || {};
    $("#ver-t").textContent = "Comprobante " + d.numero;
    $("#ver-info").innerHTML = '<span>Donante: <b>' + esc(d.nombre) + '</b></span><span>Declara: <b>' + pesos(d.monto) + '</b> el ' + esc(fecha(d.fechaTransferencia)) + '</span>' +
      '<span>Niños: <b>' + miles(d.cantidad) + '</b> (esperado ' + pesos(d.montoEsperado) + ')</span><span>Estado: <b>' + esc(d.estado) + '</b></span>' + (c.nombre ? '<span>Archivo: ' + esc(c.nombre) + '</span>' : '');
    box.innerHTML = '<p><span class="spin"></span> Abriendo…</p>';
    $("#ver-ok").hidden = d.estado === "Verificada";
    if(!dlg.open) dlg.showModal();
    obtener(d).then(function(blob){
      if(verActual !== numero) return;
      if(verUrl) URL.revokeObjectURL(verUrl);
      verUrl = URL.createObjectURL(blob);
      box.innerHTML = c.ext === "pdf" ? '<iframe src="' + verUrl + '" title="Comprobante PDF"></iframe>' : '<img src="' + verUrl + '" alt="Comprobante de ' + esc(d.numero) + '">';
      var dl = $("#ver-dl"); dl.href = verUrl; dl.download = d.numero + "." + (c.ext || "bin");
      $("#ver-tab").href = verUrl;
    }).catch(function(e){ if(e.message !== "sesión") box.innerHTML = '<p>' + esc(e.message) + '</p>'; });
  }
  $("#ver-ok").addEventListener("click", function(){ var n = verActual; $("#ver").close(); cambiarEstado(n, "Verificada"); });
  $("#ver-no").addEventListener("click", function(){ var n = verActual; $("#ver").close(); cambiarEstado(n, "Rechazada"); });
  $$("[data-cerrar]").forEach(function(b){ b.addEventListener("click", function(){ var d = b.closest("dialog"); d.close(); if(d.id === "rechazo") cancelarMotivo(); }); });
  $$("dialog").forEach(function(dlg){ dlg.addEventListener("click", function(e){ if(e.target === dlg){ dlg.close(); if(dlg.id === "rechazo") cancelarMotivo(); } }); });

  // Enlace del Excel: /admin/donaciones#NO-2026-000001 abre ese comprobante (después de escribir la contraseña).
  function abrirDesdeEnlace(){
    var m = /^#(NO-\d{4}-\d{6})$/.exec(location.hash || "");
    if(!m || !porNumero(m[1])) return;
    st.q = m[1]; $("#q").value = m[1]; render();
    ver(m[1]);
  }
  window.addEventListener("hashchange", abrirDesdeEnlace);

  /* ---------- Excel (ExcelJS) con la imagen de cada comprobante en su fila ---------- */
  function cargarExcelJS(){
    if(window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return new Promise(function(ok, mal){
      var s = document.createElement("script");
      s.src = EXCELJS; s.integrity = EXCELJS_SRI; s.crossOrigin = "anonymous";
      s.onload = function(){ window.ExcelJS ? ok(window.ExcelJS) : mal(new Error("ExcelJS no cargó")); };
      s.onerror = function(){ mal(new Error("No se pudo cargar ExcelJS. Revisa tu conexión.")); };
      document.head.appendChild(s);
    });
  }
  // Miniatura JPG (máx. 420 px) para que el Excel no pese demasiado.
  function miniatura(blob){
    return new Promise(function(ok){
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function(){
        var k = Math.min(1, 420 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ok({ base64: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height });
      };
      img.onerror = function(){ URL.revokeObjectURL(url); ok(null); };
      img.src = url;
    });
  }
  // Las fechas van en hora de Chile (ExcelJS escribe en UTC).
  function fechaExcel(iso){ var d = new Date(iso); return isNaN(d) ? null : new Date(d.getTime() - d.getTimezoneOffset() * 60000); }
  function diaExcel(ymd){ var p = String(ymd || "").split("-"); return p.length === 3 ? new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])) : null; }

  var COLOR = {
    "Pendiente de verificación": ["FFF1C7", "6B4D00"],
    "Verificada": ["DCE8FB", "123F99"],
    "Rechazada": ["FDECEB", "A30D07"],
    "Libro comprado": ["E9E1FA", "4B2A99"],
    "Entregado a los niños": ["CDEFD9", "035A2C"]
  };

  $("#xls").addEventListener("click", function(){
    var btn = this, texto = btn.textContent;
    if(!st.lista.length){ toast("Aún no hay donaciones.", true); return; }
    btn.disabled = true; btn.textContent = "Preparando Excel…";
    var filas = st.lista.slice().sort(function(a, b){ return a.numero < b.numero ? -1 : 1; });
    var base = location.origin + "/admin/donaciones#";
    cargarExcelJS().then(function(ExcelJS){
      var wb = new ExcelJS.Workbook();
      wb.creator = "ONG Nuestros Orígenes"; wb.created = new Date();
      var ws = wb.addWorksheet("Donaciones", { properties: { tabColor: { argb: "FFF7D417" } }, views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = [
        { header: "N° donación", key: "numero", width: 17 },
        { header: "Fecha/hora", key: "creado", width: 17, style: { numFmt: "dd-mm-yyyy hh:mm" } },
        { header: "Nombre", key: "nombre", width: 26 },
        { header: "Email", key: "email", width: 30 },
        { header: "Teléfono", key: "telefono", width: 16 },
        { header: "Libro", key: "libro", width: 30 },
        { header: "Color", key: "color", width: 12 },
        { header: "Cantidad de niños", key: "cantidad", width: 13 },
        { header: "Monto esperado", key: "esperado", width: 15, style: { numFmt: '"$"#,##0' } },
        { header: "Monto declarado", key: "monto", width: 16, style: { numFmt: '"$"#,##0' } },
        { header: "Fecha de transferencia", key: "fechaT", width: 17, style: { numFmt: "dd-mm-yyyy" } },
        { header: "Estado", key: "estado", width: 24 },
        { header: "Motivo de rechazo", key: "motivo", width: 30 },
        { header: "Link al comprobante", key: "link", width: 24 },
        { header: "Miniatura", key: "mini", width: 26 }
      ];
      var head = ws.getRow(1);
      head.height = 34;
      head.eachCell(function(c){
        c.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Calibri", size: 11 };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF050506" } };
        c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      });
      ws.autoFilter = { from: "A1", to: "O1" };
      var COL_MINI = 14; // columna «Miniatura» (O), contando desde 0

      var hechas = 0;
      function paso(i){
        if(i >= filas.length) return Promise.resolve();
        var d = filas[i], c = d.comprobante || {}, esPdf = c.ext === "pdf";
        var r = ws.addRow({
          numero: d.numero, creado: fechaExcel(d.creado), nombre: d.nombre, email: d.email, telefono: d.telefono || "",
          libro: d.libro || "(sin elegir, desde /donar)", color: d.color || "", cantidad: d.cantidad, esperado: d.montoEsperado, monto: d.monto, fechaT: diaExcel(d.fechaTransferencia),
          estado: d.estado, motivo: d.estado === "Rechazada" ? d.motivo || "" : "",
          link: { text: esPdf ? "Ver PDF en el panel" : "Ver en el panel", hyperlink: base + d.numero },
          mini: esPdf ? "PDF (abrir con el link)" : ""
        });
        r.alignment = { vertical: "middle", wrapText: true };
        r.getCell("numero").font = { bold: true };
        r.getCell("link").font = { color: { argb: "FF1D5BD8" }, underline: true };
        var col = COLOR[d.estado];
        if(col){ var e = r.getCell("estado"); e.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + col[0] } }; e.font = { bold: true, color: { argb: "FF" + col[1] } }; }
        if(d.monto < d.montoEsperado) r.getCell("monto").font = { bold: true, color: { argb: "FFE3120B" } };
        if(!d.libro) r.getCell("libro").font = { italic: true, color: { argb: "FF8A887F" } };
        if(i % 2) ["numero", "creado", "nombre", "email", "telefono", "libro", "color", "cantidad", "esperado", "monto", "fechaT", "motivo", "link", "mini"].forEach(function(k){ var cc = r.getCell(k); if(!cc.fill) cc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F6F2" } }; });
        r.eachCell({ includeEmpty: true }, function(cc){ cc.border = { bottom: { style: "thin", color: { argb: "FFDEDCD5" } } }; });
        var altoTexto = Math.max(24, 15 * Math.ceil(String(r.getCell("motivo").value || "").length / 34) + 8);
        if(esPdf || !c.partes || !c.partes.length){ r.height = altoTexto; return paso(i + 1); }
        btn.textContent = "Preparando Excel… " + (++hechas) + " imágenes";
        return obtener(d).then(miniatura).then(function(m){
          if(!m){ r.height = 24; r.getCell("mini").value = "(no se pudo leer la imagen)"; return; }
          var alto = 110, ancho = Math.round(m.w * alto / m.h);
          if(ancho > 180){ ancho = 180; alto = Math.round(m.h * ancho / m.w); }
          r.height = Math.max(altoTexto, (alto + 10) * 0.75); // puntos
          var id = wb.addImage({ base64: m.base64, extension: "jpeg" });
          ws.addImage(id, { tl: { col: COL_MINI + 0.05, row: r.number - 1 + 0.06 }, ext: { width: ancho, height: alto }, editAs: "oneCell" });
        }, function(){ r.height = 24; r.getCell("mini").value = "(no se pudo abrir)"; }).then(function(){ return paso(i + 1); });
      }
      return paso(0).then(function(){
        // Hoja de resumen
        var t = totales(), rs = wb.addWorksheet("Resumen", { properties: { tabColor: { argb: "FF00A651" } } });
        rs.columns = [{ width: 38 }, { width: 18 }];
        rs.addRow(["Campaña de verano · Regala un libro y el taller de verano"]).font = { bold: true, size: 14 };
        rs.addRow(["Generado el " + new Date().toLocaleString("es-CL")]).font = { color: { argb: "FF55554F" } };
        rs.addRow([]);
        [["Total recaudado (verificado)", t.recaudado, '"$"#,##0'], ["Libros financiados", t.libros], ["Libros pendientes de pedir", t.porPedir],
         ["Libros comprados", t.comprados], ["Libros entregados a los niños", t.entregados], ["Donaciones por verificar", t.pend],
         ["Monto declarado por verificar", t.pendMonto, '"$"#,##0'], ["Donaciones rechazadas", t.rech], ["Total de donaciones registradas", filas.length]
        ].forEach(function(x){ var r = rs.addRow([x[0], x[1]]); r.getCell(1).font = { bold: true }; if(x[2]) r.getCell(2).numFmt = x[2]; });
        rs.addRow([]);
        rs.addRow(["Precio por niño (1 libro + taller de verano)", PRECIO]).getCell(2).numFmt = '"$"#,##0';

        // Libros por título y color: sirve para hacer el pedido a la editorial (solo donaciones válidas).
        var porLibro = {};
        filas.forEach(function(d){
          if(VALIDAS.indexOf(d.estado) < 0 || !(+d.libros)) return;
          var k = libroDe(d), x = porLibro[k] || (porLibro[k] = { libro: d.libro || "(sin elegir, desde /donar)", color: d.color || "", fin: 0, pedir: 0, comprados: 0, entregados: 0 });
          var n = +d.libros || 0;
          x.fin += n;
          if(d.estado === "Verificada") x.pedir += n;
          if(d.estado === "Libro comprado" || d.estado === "Entregado a los niños") x.comprados += n;
          if(d.estado === "Entregado a los niños") x.entregados += n;
        });
        rs.addRow([]);
        rs.addRow(["Libros por título y color"]).font = { bold: true, size: 13 };
        rs.getColumn(3).width = 14; rs.getColumn(4).width = 14; rs.getColumn(5).width = 14; rs.getColumn(6).width = 14;
        var th = rs.addRow(["Libro", "Color", "Financiados", "Por pedir", "Comprados", "Entregados"]);
        th.eachCell(function(c){ c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF050506" } }; c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; });
        var claves = Object.keys(porLibro).sort(function(a, b){ return porLibro[b].fin - porLibro[a].fin || (a < b ? -1 : 1); });
        if(!claves.length) rs.addRow(["Aún no hay donaciones verificadas."]).font = { italic: true, color: { argb: "FF8A887F" } };
        claves.forEach(function(k){
          var x = porLibro[k], r = rs.addRow([x.libro, x.color, x.fin, x.pedir, x.comprados, x.entregados]);
          r.getCell(1).alignment = { wrapText: true, vertical: "middle" };
          if(x.pedir) r.getCell(4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF6C2" } };
          r.getCell(4).font = { bold: true };
        });
        return wb.xlsx.writeBuffer();
      });
    }).then(function(buf){
      var blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "donaciones-campana-verano-" + new Date().toISOString().slice(0, 10) + ".xlsx";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(a.href); }, 60000);
      toast("Excel descargado: " + miles(filas.length) + " donaciones.");
    }).catch(function(e){ if(e.message !== "sesión") toast(e.message || "No se pudo crear el Excel.", true); })
      .then(function(){ btn.disabled = false; btn.textContent = texto; });
  });

  /* ---------- inicio ---------- */
  fetch(API + "?accion=config").then(function(r){ return r.json(); }).then(function(c){
    if(c && c.panel === false) return sinClave();
    if(ses()) cargar(true); else login();
  }).catch(function(){ if(ses()) cargar(true); else login(); });
})();
