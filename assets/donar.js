/* =========================================================
   Campaña de verano · donaciones (donar.html y ventana «Donar» de biblioteca.html)
   Habla con api/donaciones.js. Sin códigos QR.
   ========================================================= */
(function(){
  "use strict";
  var PRECIO = 24990;
  var MAX_BYTES = 5 * 1024 * 1024;     // 5 MB
  var PARTE = 2.5 * 1024 * 1024;       // cada subida (Vercel acepta hasta 4,5 MB por solicitud)
  var API = "/api/donaciones";
  var ESTADOS = ["Pendiente de verificación", "Verificada", "Libro comprado", "Entregado a los niños"];
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var inicio = Date.now();

  function $(s, r){ return (r || document).querySelector(s); }
  function $$(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function miles(n){ return Math.round(n).toLocaleString("es-CL"); }
  function pesos(n){ return "$" + miles(n); }
  function entero(v){ var d = String(v == null ? "" : v).replace(/\D/g, "").slice(0, 12); return d ? parseInt(d, 10) : 0; }
  function ninosTxt(n){ return miles(n) + (n === 1 ? " niño" : " niños"); }
  function librosTxt(n){ return miles(n) + (n === 1 ? " libro" : " libros"); }
  function mb(b){ return (b / 1048576).toLocaleString("es-CL", {maximumFractionDigits: 1}) + " MB"; }
  function kb(b){ return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + " KB" : mb(b); }
  function guardado(k, v){ try{ if(v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); }catch(e){} return null; }
  function hoyISO(){ var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fechaLarga(iso){
    if(!iso) return "";
    var d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T12:00:00") : new Date(iso);
    return isNaN(d) ? "" : d.toLocaleDateString("es-CL", {day: "numeric", month: "long", year: "numeric"});
  }
  function icon(id){ return '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'; }

  function api(accion, body){
    return fetch(API + "?accion=" + accion, { method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body) })
      .then(function(r){
        return r.json().catch(function(){ return { ok: false, error: r.status === 413 ? "El archivo es demasiado grande (máximo 5 MB)." : "El servidor no respondió bien (" + r.status + "). Intenta de nuevo." }; })
          .then(function(j){ j.status = r.status; return j; });
      }, function(){ return { ok: false, error: "Sin conexión. Revisa tu internet e intenta de nuevo." }; });
  }

  /* ---------- copiar ---------- */
  // Copia con el método antiguo (funciona aunque el navegador bloquee el portapapeles moderno).
  function copiarAntiguo(texto){
    var t = document.createElement("textarea"), ok = false;
    t.value = texto; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.top = "0"; t.style.opacity = "0";
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, texto.length);
    try{ ok = document.execCommand("copy"); }catch(e){ ok = false; }
    document.body.removeChild(t);
    return ok;
  }
  function copiar(texto){
    if(copiarAntiguo(texto)) return Promise.resolve();
    if(navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto);
    return Promise.reject(new Error("sin portapapeles"));
  }
  function marcarCopiado(btn, txt, fallo){
    var s = $("span", btn) || btn, antes = btn.getAttribute("data-label") || s.textContent;
    btn.setAttribute("data-label", antes);
    s.textContent = txt || "Copiado";
    btn.classList.toggle("is-ok", !fallo);
    btn.classList.toggle("is-fail", !!fallo);
    clearTimeout(btn._t);
    btn._t = setTimeout(function(){ s.textContent = antes; btn.classList.remove("is-ok", "is-fail"); }, 1800);
  }
  document.addEventListener("click", function(e){
    var b = e.target.closest("[data-copy]");
    if(b){ copiar(b.getAttribute("data-copy")).then(function(){ marcarCopiado(b); }, function(){ marcarCopiado(b, "Cópialo a mano", true); }); return; }
    var all = e.target.closest("[data-copy-all]");
    if(all){
      var txt = "ONG NUESTROS ORÍGENES\nRUT: 65.088.935-5\nBanco: BancoEstado\nTipo de cuenta: Cuenta Vista\nN° de cuenta: 38171596987\nMonto: " + pesos(deposito());
      copiar(txt).then(function(){ marcarCopiado(all, "Datos copiados"); }, function(){ marcarCopiado(all, "Cópialos a mano", true); });
    }
  });

  /* ---------- 1 · calculadora ---------- */
  var otraBox = $("#dn-otra-box"), otra = $("#dn-otra"), mayor = $("#dn-mayor"), mayorBox = $("#dn-mayor-box"), mayorMonto = $("#dn-mayor-monto");
  var radios = $$('input[name="dn-n"]');
  function ninos(){
    var r = radios.filter(function(x){ return x.checked; })[0];
    if(!r) return 1;
    if(r.value === "otra") return Math.min(10000, entero(otra.value));
    return parseInt(r.value, 10);
  }
  function deposito(){
    var total = ninos() * PRECIO;
    var m = mayor && mayor.checked ? entero(mayorMonto.value) : 0;
    return m > total ? m : total;
  }
  function pintar(){
    var n = ninos(), total = n * PRECIO, dep = deposito();
    if(otraBox) otraBox.hidden = !radios.some(function(x){ return x.checked && x.value === "otra"; });
    $("#dn-total").textContent = n ? pesos(dep) : "$—";
    var det = n ? ninosTxt(n) + " × " + pesos(PRECIO) + (dep > total ? " + " + pesos(dep - total) + " para el taller de verano" : "") : "Escribe para cuántos niños quieres donar";
    $("#dn-detalle").textContent = det;
    if(mayorBox){
      mayorBox.hidden = !mayor.checked;
      var hint = $("#dn-mayor-hint"), m = entero(mayorMonto.value);
      if(mayor.checked && m && m < total){ hint.textContent = "El monto debe ser igual o mayor a " + pesos(total) + "."; hint.classList.add("is-err"); }
      else { hint.textContent = "Debe ser igual o mayor a " + pesos(total || PRECIO) + ". El excedente se destina al taller de verano."; hint.classList.remove("is-err"); }
    }
    $$("[data-monto]").forEach(function(el){ el.textContent = n ? pesos(dep) : "$—"; });
    $$("[data-copy-monto]").forEach(function(el){ el.setAttribute("data-copy", String(n ? dep : "")); });
    // El formulario sigue lo elegido arriba hasta que la persona lo cambie a mano.
    if(n && fCant && !fCant.dataset.tocado) fCant.value = n;
    if(n && fMonto && !fMonto.dataset.tocado) fMonto.value = miles(dep);
    revisarMonto();
  }
  radios.forEach(function(r){ r.addEventListener("change", function(){ pintar(); if(r.value === "otra" && r.checked) otra.focus(); }); });
  if(otra) otra.addEventListener("input", pintar);
  if(mayor) mayor.addEventListener("change", function(){ pintar(); if(mayor.checked){ if(!mayorMonto.value) mayorMonto.value = miles(ninos() * PRECIO || PRECIO); mayorMonto.focus(); mayorMonto.select(); } });
  function formatearMiles(input){
    input.addEventListener("input", function(){
      var n = entero(input.value);
      input.value = n ? miles(n) : "";
      try{ input.setSelectionRange(input.value.length, input.value.length); }catch(e){}
    });
  }
  if(mayorMonto){ formatearMiles(mayorMonto); mayorMonto.addEventListener("input", pintar); }

  /* ---------- 3 · formulario ---------- */
  var form = $("#dn-form");
  var fCant = $("#f-cant"), fMonto = $("#f-monto"), fFecha = $("#f-fecha"), fFile = $("#f-file"), fMenor = $("#f-menor"), fTerm = $("#f-terminos");
  var msg = form && $(".form__msg", form), send = form && $(".dn-send", form);
  var archivo = null; // { file, tipo, url, subida: { partes, tipo, nombre } }

  if(fFecha){ fFecha.max = hoyISO(); fFecha.value = hoyISO(); }
  if(fMonto) formatearMiles(fMonto);
  [fCant, fMonto].forEach(function(el){ if(el) el.addEventListener("input", function(){ el.dataset.tocado = "1"; revisarMonto(); }); });

  function revisarMonto(){
    if(!form) return;
    var cant = Math.max(0, parseInt(fCant.value, 10) || 0), monto = entero(fMonto.value), esperado = cant * PRECIO;
    var esp = $("#dn-esperado");
    if(cant && monto >= esperado){
      var exc = monto - esperado;
      esp.innerHTML = "Monto esperado para " + esc(ninosTxt(cant)) + ": <b>" + pesos(esperado) + "</b>" + (exc ? " · " + pesos(exc) + " extra para el taller de verano" : "") + ".";
    } else if(cant){
      esp.innerHTML = "Monto esperado para " + esc(ninosTxt(cant)) + ": <b>" + pesos(esperado) + "</b>.";
    } else esp.textContent = "";
    var menor = !!(cant && monto && monto < esperado);
    var box = $("#dn-menor");
    box.hidden = !menor;
    if(menor){
      var libros = Math.floor(monto / PRECIO);
      $("#dn-menor-t").innerHTML = "<b>El monto depositado (" + pesos(monto) + ") es menor a " + pesos(esperado) + "</b>, lo que corresponde a " + esc(ninosTxt(cant)) + ". " +
        (libros ? "Con este monto se financia" + (libros === 1 ? " " : "n ") + esc(librosTxt(libros)) + " con su taller de verano." : "Este aporte no alcanza para un libro de la campaña.");
    } else if(fMenor) fMenor.checked = false;
  }

  /* comprobante: elegir, vista previa, quitar */
  function tipoDe(file){
    var t = (file.type || "").toLowerCase(), n = (file.name || "").toLowerCase();
    if(t === "image/jpeg" || t === "image/jpg" || /\.jpe?g$/.test(n)) return "image/jpeg";
    if(t === "image/png" || /\.png$/.test(n)) return "image/png";
    if(t === "application/pdf" || /\.pdf$/.test(n)) return "application/pdf";
    return "";
  }
  function quitarArchivo(){
    if(archivo && archivo.url) URL.revokeObjectURL(archivo.url);
    archivo = null;
    if(fFile) fFile.value = "";
    var p = $("#dn-prev"); p.hidden = true; p.innerHTML = "";
    $("#dn-drop").classList.remove("has-file");
  }
  function elegir(file){
    if(!file) return;
    var tipo = tipoDe(file);
    if(!tipo){ quitarArchivo(); return aviso("El comprobante debe ser una imagen JPG o PNG, o un PDF.", fFile); }
    if(file.size > MAX_BYTES){ quitarArchivo(); return aviso("El archivo pesa " + mb(file.size) + ". El máximo es 5 MB: prueba con una captura de pantalla.", fFile); }
    if(!file.size){ quitarArchivo(); return aviso("El archivo está vacío.", fFile); }
    if(archivo && archivo.url) URL.revokeObjectURL(archivo.url);
    archivo = { file: file, tipo: tipo, url: URL.createObjectURL(file) };
    var p = $("#dn-prev");
    p.innerHTML = (tipo === "application/pdf"
        ? '<a class="dn-prev__th dn-prev__th--pdf" href="' + archivo.url + '" target="_blank" rel="noopener" aria-label="Ver PDF">PDF</a>'
        : '<a class="dn-prev__th" href="' + archivo.url + '" target="_blank" rel="noopener" aria-label="Ver imagen en grande"><img src="' + archivo.url + '" alt="Vista previa del comprobante"></a>') +
      '<div class="dn-prev__b"><b>' + esc(file.name || "comprobante") + '</b><span>' + kb(file.size) + ' · listo para enviar</span></div>' +
      '<button class="dn-prev__x" type="button" data-quitar>Quitar</button>';
    p.hidden = false;
    $("#dn-drop").classList.add("has-file");
    if(msg && msg.textContent && /comprobante|archivo/i.test(msg.textContent)) msg.textContent = "";
  }
  if(fFile) fFile.addEventListener("change", function(){ elegir(fFile.files && fFile.files[0]); });
  var drop = $("#dn-drop");
  if(drop){
    drop.addEventListener("click", function(e){ if(e.target.closest("[data-quitar]")) quitarArchivo(); });
    ["dragenter", "dragover"].forEach(function(ev){ drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.add("is-over"); }); });
    ["dragleave", "drop"].forEach(function(ev){ drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.remove("is-over"); }); });
    drop.addEventListener("drop", function(e){ var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if(f) elegir(f); });
  }

  // Las fotos grandes se achican (hasta 2000 px, JPG) para que suban rápido y se vean bien en el Excel.
  function preparar(a){
    if(a.tipo === "application/pdf" || a.file.size <= 1200000) return Promise.resolve({ blob: a.file, tipo: a.tipo });
    return new Promise(function(ok){
      var img = new Image();
      img.onload = function(){
        try{
          var k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function(b){ ok(b && b.size < a.file.size ? { blob: b, tipo: "image/jpeg" } : { blob: a.file, tipo: a.tipo }); }, "image/jpeg", 0.86);
        }catch(e){ ok({ blob: a.file, tipo: a.tipo }); }
      };
      img.onerror = function(){ ok({ blob: a.file, tipo: a.tipo }); };
      img.src = a.url;
    });
  }
  function base64(blob){
    return new Promise(function(ok, mal){
      var r = new FileReader();
      r.onload = function(){ ok(String(r.result).split(",")[1] || ""); };
      r.onerror = function(){ mal(new Error("No pudimos leer el archivo.")); };
      r.readAsDataURL(blob);
    });
  }
  function subirParte(cuerpo, alAvanzar){
    return new Promise(function(ok){
      var x = new XMLHttpRequest();
      x.open("POST", API + "?accion=subir");
      x.setRequestHeader("Content-Type", "application/json");
      x.upload.onprogress = function(e){ if(e.lengthComputable) alAvanzar(e.loaded / e.total); };
      x.onload = function(){
        var j; try{ j = JSON.parse(x.responseText); }catch(e){ j = { ok: false, error: x.status === 413 ? "El archivo es demasiado grande (máximo 5 MB)." : "No pudimos subir el comprobante (" + x.status + ")." }; }
        ok(j);
      };
      x.onerror = function(){ ok({ ok: false, error: "Se cortó la conexión al subir el comprobante. Intenta de nuevo." }); };
      x.send(JSON.stringify(cuerpo));
    });
  }
  function subir(a, progreso){
    if(a.subida) return Promise.resolve(a.subida); // ya se subió (por ejemplo, si antes faltaba otro dato)
    return preparar(a).then(function(p){
      var total = Math.max(1, Math.ceil(p.blob.size / PARTE)), partes = [];
      if(p.blob.size > MAX_BYTES) throw new Error("El archivo pesa más de 5 MB.");
      function una(i){
        if(i >= total){ a.subida = { tipo: p.tipo, nombre: a.file.name || "", partes: partes }; return a.subida; }
        return base64(p.blob.slice(i * PARTE, (i + 1) * PARTE)).then(function(datos){
          return subirParte({ tipo: p.tipo, parte: i + 1, datos: datos }, function(f){ progreso((i + f) / total); });
        }).then(function(j){
          if(!j.ok) throw new Error(j.error || "No pudimos subir el comprobante.");
          partes.push({ id: j.id, bytes: j.bytes, parte: j.parte, firma: j.firma });
          return una(i + 1);
        });
      }
      return una(0);
    });
  }

  function aviso(texto, campo){
    if(msg){ msg.textContent = texto; msg.classList.remove("is-ok"); }
    $$(".field--err", form).forEach(function(f){ f.classList.remove("field--err"); });
    $$("[aria-invalid]", form).forEach(function(f){ f.removeAttribute("aria-invalid"); });
    if(campo){
      var f = campo.closest(".field"); if(f) f.classList.add("field--err");
      campo.setAttribute("aria-invalid", "true");
      if(campo.type === "file") $("#dn-drop").scrollIntoView({ block: "center", behavior: "smooth" });
      else campo.focus();
    }
    return false;
  }
  function ocupado(si, texto){
    if(!send) return;
    send.disabled = si;
    send.classList.toggle("is-busy", si);
    send.innerHTML = si ? '<span class="dn-spin" aria-hidden="true"></span>' + esc(texto || "Enviando…") : "Enviar donación";
  }

  function validar(){
    var nombre = form.nombre.value.trim(), email = form.email.value.trim(), tel = form.telefono.value.trim();
    var cant = Number(fCant.value), monto = entero(fMonto.value);
    var colores = $$('input[name="dn-color"]');
    if(colores.length && !colorElegido()){
      var fsColor = $("#dnb-colores"); if(fsColor) fsColor.classList.add("is-err");
      aviso("Elige el color del libro (arriba, en el paso 1).");
      colores[0].focus();
      return false;
    }
    if(nombre.length < 3 || !/\s/.test(nombre)) return aviso("Escribe tu nombre completo (nombre y apellido).", form.nombre);
    if(!EMAIL.test(email)) return aviso("Revisa tu email: lo usaremos para avisarte el estado de tu donación.", form.email);
    if(tel && tel.replace(/\D/g, "").length < 8) return aviso("Revisa tu teléfono o déjalo en blanco.", form.telefono);
    if(!Number.isInteger(cant) || cant < 1) return aviso("Indica para cuántos niños es tu donación (número entero, mínimo 1).", fCant);
    if(cant > 10000) return aviso("Para donaciones tan grandes escríbenos por WhatsApp.", fCant);
    if(!monto) return aviso("Escribe el monto que depositaste.", fMonto);
    if(!fFecha.value) return aviso("Indica la fecha de la transferencia.", fFecha);
    if(fFecha.value > hoyISO()) return aviso("La fecha de la transferencia no puede ser futura.", fFecha);
    if(!archivo) return aviso("Sube el comprobante de pago (JPG, PNG o PDF de hasta 5 MB).", fFile);
    if(monto < cant * PRECIO && !fMenor.checked){
      $("#dn-menor").hidden = false;
      return aviso("El monto es menor a lo que corresponde a " + ninosTxt(cant) + ". Lee el aviso y marca la casilla para enviar igual.", fMenor);
    }
    if(!fTerm.checked) return aviso("Para enviar, acepta los términos y condiciones.", fTerm);
    return true;
  }

  if(form) form.addEventListener("submit", function(e){
    e.preventDefault();
    if(send.disabled) return;          // evita envíos duplicados
    if(!validar()) return;
    aviso("");
    ocupado(true, "Subiendo comprobante…");
    var cant = Number(fCant.value), monto = entero(fMonto.value);
    subir(archivo, function(f){ ocupado(true, "Subiendo comprobante… " + Math.min(99, Math.round(f * 100)) + "%"); })
      .then(function(sub){
        ocupado(true, "Registrando tu donación…");
        return api("registrar", {
          nombre: form.nombre.value.trim(), email: form.email.value.trim(), telefono: form.telefono.value.trim(),
          libro: libroActual, color: colorElegido(), cantidad: cant, monto: monto, fechaTransferencia: fFecha.value, aceptaMenor: fMenor.checked,
          terminos: fTerm.checked, comprobante: sub, web: form.web.value, t: Date.now() - inicio
        });
      })
      .then(function(j){
        if(!j.ok){
          ocupado(false);
          if(/subir el comprobante/i.test(j.error || "") && archivo) archivo.subida = null;
          var campo = { nombre: form.nombre, email: form.email, telefono: form.telefono, cantidad: fCant, monto: fMonto, fecha: fFecha, comprobante: fFile, terminos: fTerm }[j.campo];
          if(j.menor){ $("#dn-menor").hidden = false; campo = fMenor; }
          return aviso(j.error || "No pudimos registrar tu donación. Intenta de nuevo.", campo);
        }
        listo(j, form.email.value.trim());
      })
      .catch(function(err){
        ocupado(false);
        if(archivo) archivo.subida = null;
        aviso((err && err.message) || "No pudimos enviar tu donación. Intenta de nuevo.");
      });
  });

  function listo(j, email){
    guardado("dn-ultima", j.numero);
    var done = $("#dn-done");
    var exc = j.monto - j.montoEsperado;
    var enVentana = !!(buy && !buy.hidden);
    if(enVentana) buyHecha = true;
    // En la Biblioteca no hay sección de consulta: el botón lleva a donar.html con el número ya escrito.
    var consulta = qForm ? '<a class="btn btn--ink" href="#consulta" data-ver="' + esc(j.numero) + '">Consultar estado</a>'
      : '<a class="btn btn--ink" href="donar.html?n=' + encodeURIComponent(j.numero) + '#consulta">Consultar estado</a>';
    done.innerHTML =
      '<div class="done__ok">' + icon("i-check") + '</div>' +
      '<h2>¡Gracias! Registramos tu donación</h2>' +
      '<p>Tu número de donación es:</p>' +
      '<div class="dn-num"><b>' + esc(j.numero) + '</b><button class="dn-copy dn-copy--dark" type="button" data-copy="' + esc(j.numero) + '">' + icon("i-copy") + '<span>Copiar número</span></button></div>' +
      '<p class="dn-guarda">Guarda este número para consultar el estado de tu donación.</p>' +
      '<p class="dn-done__st">Estado: <span class="dn-badge" data-e="' + esc(j.estado) + '">' + esc(j.estado) + '</span></p>' +
      '<ul class="dn-done__sum">' +
        (j.libro ? '<li><span>Libro</span><b>' + esc(j.libro + (j.color ? " · " + j.color : "")) + '</b></li>' : '') +
        '<li><span>Niños / libros</span><b>' + esc(miles(j.cantidad)) + '</b></li>' +
        '<li><span>Monto declarado</span><b>' + pesos(j.monto) + '</b></li>' +
        (exc > 0 ? '<li><span>Extra para el taller de verano</span><b>' + pesos(exc) + '</b></li>' : '') +
      '</ul>' +
      '<p>Revisaremos el depósito en la cuenta de la ONG y te escribiremos a <b>' + esc(email) + '</b> cuando cambie el estado.</p>' +
      '<div class="dn-done__acts">' + consulta +
      '<button class="btn btn--ghost" type="button" data-otra>Registrar otra donación</button>' +
      (enVentana ? '<button class="btn btn--ghost" type="button" data-close>Cerrar</button>' : '') + '</div>';
    form.hidden = true;
    done.hidden = false;
    done.scrollIntoView({ block: "start", behavior: "smooth" });
    done.focus({ preventScroll: true });
    var qn = $("#q-num"), qe = $("#q-email");
    if(qn) qn.value = j.numero;
    if(qe) qe.value = email;
  }
  var doneBox = $("#dn-done");
  if(doneBox) doneBox.addEventListener("click", function(e){
    if(e.target.closest("[data-otra]")){
      form.reset(); quitarArchivo(); ocupado(false); aviso("");
      delete fCant.dataset.tocado; delete fMonto.dataset.tocado;
      fFecha.value = hoyISO(); inicio = Date.now();
      doneBox.hidden = true; form.hidden = false; pintar();
      $("#aportar").scrollIntoView({ block: "start", behavior: "smooth" });
    }
    if(e.target.closest("[data-ver]")) setTimeout(function(){ consultar(); }, 50);
  });

  /* ---------- ventanas: mantener el foco adentro con Tab ---------- */
  function atrapar(cont, e){
    var f = $$('a[href],button:not([disabled]),input:not([type="hidden"]),select,textarea,[tabindex]:not([tabindex="-1"])', cont).filter(function(x){ return x.offsetParent !== null; });
    if(!f.length) return;
    if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
    else if(!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
  }
  function soltarPagina(){ if(!$(".modal:not([hidden])")) document.body.classList.remove("lock"); }

  /* ---------- ventana «Donar» de la Biblioteca (biblioteca.html) ---------- */
  // assets/main.js pone el libro y sus colores (radios name="dn-color") y llama a window.dnDonar.abrir().
  // Si se cierra sin enviar y se vuelve a abrir el mismo libro, lo escrito se conserva.
  var buy = $("#dn-buy"), libroActual = "", buyFoco = null, buyHecha = false;
  function colorElegido(){ var r = $('input[name="dn-color"]:checked'); return r ? r.value : ""; }
  function reiniciar(){
    form.reset(); quitarArchivo(); ocupado(false); aviso("");
    delete fCant.dataset.tocado; delete fMonto.dataset.tocado;
    fFecha.value = hoyISO(); inicio = Date.now();
    var d = $("#dn-done"); d.hidden = true; d.innerHTML = "";
    form.hidden = false;
    radios.forEach(function(r){ r.checked = r.value === "1"; });
    if(otra) otra.value = "";
    if(mayor) mayor.checked = false;
    if(mayorMonto) mayorMonto.value = "";
    pintar();
  }
  function abrirDonar(libro, nuevo, trigger){
    if(!buy || !form) return false;
    if(nuevo || buyHecha || libro !== libroActual){ reiniciar(); buyHecha = false; buy.scrollTop = 0; }
    libroActual = String(libro || "");
    buyFoco = trigger || document.activeElement;
    buy.hidden = false; document.body.classList.add("lock");
    setTimeout(function(){
      var f = $('input[name="dn-color"]:checked', buy) || $('input[name="dn-color"]', buy) || $('input[name="dn-n"]:checked', buy);
      if(f) f.focus({ preventScroll: true });
    }, 30);
    return true;
  }
  function cerrarDonar(){
    if(!buy || buy.hidden) return;
    buy.hidden = true; soltarPagina();
    if(buyFoco && buyFoco.focus) buyFoco.focus();
  }
  if(buy){
    buy.addEventListener("click", function(e){ if(e.target === buy || e.target.closest("[data-close]")) cerrarDonar(); });
    buy.addEventListener("change", function(e){
      if(e.target.name !== "dn-color") return;
      var fs = $("#dnb-colores"); if(fs) fs.classList.remove("is-err");
      if(msg && /color/.test(msg.textContent)) aviso("");
    });
    // Va antes que el de los términos: si esa ventana está abierta, Escape solo cierra los términos.
    document.addEventListener("keydown", function(e){
      if(buy.hidden || (tyc && !tyc.hidden)) return;
      if(e.key === "Escape") cerrarDonar();
      else if(e.key === "Tab") atrapar(buy, e);
    });
    window.dnDonar = { abrir: abrirDonar, cerrar: cerrarDonar };
  }

  /* ---------- términos y condiciones (ventana) ---------- */
  var tyc = $("#dn-tyc"), modal = tyc, ultimoFoco = null;
  function abrirTyc(){
    ultimoFoco = document.activeElement;
    modal.hidden = false; document.body.classList.add("lock");
    $(".modal__x", modal).focus();
  }
  function cerrarTyc(){
    modal.hidden = true; soltarPagina();
    if(ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }
  if(modal){
    document.addEventListener("click", function(e){
      var a = e.target.closest("[data-tyc]");
      if(a){ e.preventDefault(); abrirTyc(); }
    });
    modal.addEventListener("click", function(e){
      if(e.target === modal || e.target.closest("[data-close]")) cerrarTyc();
      if(e.target.closest("[data-tyc-ok]")){ fTerm.checked = true; if(msg && /términos/.test(msg.textContent)) aviso(""); cerrarTyc(); }
    });
    document.addEventListener("keydown", function(e){
      if(modal.hidden) return;
      if(e.key === "Escape") cerrarTyc();
      if(e.key === "Tab") atrapar(modal, e);
    });
  }

  /* ---------- consulta tu donación ---------- */
  var qForm = $("#dn-q"), qNum = $("#q-num"), qEmail = $("#q-email"), qMsg = qForm && $(".dn-q__msg", qForm), res = $("#dn-res");
  if(qNum){
    var url = new URLSearchParams(location.search).get("n");
    qNum.value = (url || guardado("dn-ultima") || "").toUpperCase();
    qNum.addEventListener("input", function(){ var p = qNum.selectionStart; qNum.value = qNum.value.toUpperCase(); try{ qNum.setSelectionRange(p, p); }catch(e){} });
  }
  function normalNumero(v){
    var s = String(v || "").toUpperCase().replace(/\s+/g, "");
    var m = /^N?O?-?(\d{4})-?(\d{1,6})$/.exec(s);
    return m ? "NO-" + m[1] + "-" + ("000000" + m[2]).slice(-6) : s;
  }
  function consultar(){
    var numero = normalNumero(qNum.value), email = qEmail.value.trim();
    qNum.value = numero;
    if(!/^NO-\d{4}-\d{6}$/.test(numero)){ qMsg.textContent = "Escribe el número completo, por ejemplo NO-2026-000001."; qNum.focus(); return; }
    if(!EMAIL.test(email)){ qMsg.textContent = "Escribe el email con el que registraste la donación."; qEmail.focus(); return; }
    var btn = $("button", qForm);
    btn.disabled = true; qMsg.textContent = "Consultando…";
    api("consultar", { numero: numero, email: email }).then(function(j){
      btn.disabled = false;
      if(!j.ok){ qMsg.textContent = j.error || "No pudimos consultar. Intenta de nuevo."; res.hidden = true; return; }
      qMsg.textContent = "";
      pintarEstado(j);
    });
  }
  if(qForm) qForm.addEventListener("submit", function(e){ e.preventDefault(); consultar(); });

  function pintarEstado(j){
    var rechazada = j.estado === "Rechazada";
    var idx = ESTADOS.indexOf(j.estado), f = j.fechas || {};
    var pasos = ESTADOS.map(function(s, i){
      var cls = !rechazada && i < idx ? "is-done" : !rechazada && i === idx ? "is-done is-now" : "";
      return '<li class="' + cls + '"><span class="dot"></span><b>' + esc(s) + '</b><time>' + esc(!rechazada && i <= idx ? fechaLarga(f[s]) : "") + '</time></li>';
    }).join("");
    res.innerHTML =
      '<div class="dn-res__top"><div><span class="dn-res__l">Donación</span><b class="dn-res__n">' + esc(j.numero) + '</b></div>' +
      '<span class="dn-badge" data-e="' + esc(j.estado) + '">' + esc(j.estado) + '</span></div>' +
      (rechazada
        ? '<div class="dn-alert dn-alert--err"><p><b>Tu donación fue rechazada.</b></p>' + (j.motivo ? '<p>Motivo: ' + esc(j.motivo) + '</p>' : '') +
          '<p>Si crees que es un error, escríbenos por WhatsApp con tu número de donación.</p></div>'
        : '<ol class="dn-line">' + pasos + '</ol>') +
      '<ul class="dn-done__sum">' +
        (j.libro ? '<li><span>Libro</span><b>' + esc(j.libro + (j.color ? " · " + j.color : "")) + '</b></li>' : '') +
        '<li><span>Niños / libros</span><b>' + esc(miles(j.cantidad)) + '</b></li>' +
        '<li><span>Monto declarado</span><b>' + pesos(j.monto) + '</b></li>' +
        '<li><span>Registrada el</span><b>' + esc(fechaLarga(j.creado)) + '</b></li>' +
      '</ul>';
    res.hidden = false;
    res.focus({ preventScroll: true });
    res.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  /* ---------- portada (recuadro reemplazable en data/donacion.json) ---------- */
  if($("#dn-cover")) fetch("data/donacion.json", { cache: "no-cache" }).then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
    var src = d && d.portada ? String(d.portada).replace(/^\/+/, "") : "";
    var cover = $("#dn-cover");
    if(!src || !cover || !/^(assets\/|https:\/\/)/.test(src)) return;
    var img = new Image();
    img.onload = function(){ cover.innerHTML = ""; cover.appendChild(img); cover.classList.add("has-img"); };
    img.alt = "Portada referencial del libro"; img.src = src; img.decoding = "async";
  }).catch(function(){});

  pintar();
})();
