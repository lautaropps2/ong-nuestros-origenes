<!-- Campaña de verano · formulario para informar la donación (se usa en donar.html y en la ventana «Donar» de biblioteca.html) -->
<form class="form dn-form" id="dn-form" novalidate>
  <div class="dn-form__grid">
    <div class="field"><label for="f-nombre">Nombre completo *</label><input id="f-nombre" name="nombre" autocomplete="name" maxlength="100" required></div>
    <div class="field"><label for="f-email">Email *</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="120" required></div>
    <div class="field"><label for="f-tel">Teléfono <small>(opcional)</small></label><input id="f-tel" name="telefono" type="tel" autocomplete="tel" placeholder="+56 9 ..." maxlength="30"></div>
    <div class="field"><label for="f-cant">Cantidad de niños / libros *</label><input id="f-cant" name="cantidad" type="number" inputmode="numeric" min="1" max="10000" step="1" value="1" required></div>
    <div class="field"><label for="f-monto">Monto depositado *</label><div class="dn-money"><span aria-hidden="true">$</span><input id="f-monto" name="monto" inputmode="numeric" autocomplete="off" placeholder="24.990" required></div></div>
    <div class="field"><label for="f-fecha">Fecha de la transferencia *</label><input id="f-fecha" name="fecha" type="date" required></div>
  </div>
  <p class="dn-esperado" id="dn-esperado" aria-live="polite"></p>

  <div class="dn-file" id="dn-drop">
    <input class="sr-only" type="file" id="f-file" accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf">
    <label class="btn btn--ink" for="f-file"><svg aria-hidden="true"><use href="#i-upload"/></svg>Subir comprobante de pago</label>
    <p class="dn-file__hint">JPG, PNG o PDF · máximo 5 MB</p>
    <div class="dn-prev" id="dn-prev" hidden></div>
  </div>

  <div class="dn-alert" id="dn-menor" hidden>
    <p id="dn-menor-t"></p>
    <p>Los aportes inferiores a $24.990 no se asignan a esta campaña; se destinan a los fondos generales de la ONG y no son reembolsables.</p>
    <label class="check"><input type="checkbox" id="f-menor"> Entiendo y quiero enviar mi donación igual</label>
  </div>

  <div class="check dn-tyc"><input type="checkbox" id="f-terminos" required><p><label for="f-terminos">Acepto los</label> <a href="terminos-donacion.html" data-tyc>términos y condiciones</a></p></div>
  <div class="hp" aria-hidden="true"><label for="f-web">No llenar</label><input id="f-web" name="web" tabindex="-1" autocomplete="off"></div>
  <p class="form__msg" role="status" aria-live="polite"></p>
  <button class="btn dn-send" type="submit">Enviar donación</button>
</form>
<div class="dn-done" id="dn-done" hidden tabindex="-1"></div>
