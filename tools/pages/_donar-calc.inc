<!-- Campaña de verano · elegir cuántos niños y monto a depositar (se usa en donar.html y en la ventana «Donar» de biblioteca.html) -->
<fieldset class="dn-chips">
  <legend class="sr-only">¿Para cuántos niños?</legend>
  <label class="dn-chip"><input type="radio" name="dn-n" value="1" checked><span>1</span></label>
  <label class="dn-chip"><input type="radio" name="dn-n" value="5"><span>5</span></label>
  <label class="dn-chip"><input type="radio" name="dn-n" value="10"><span>10</span></label>
  <label class="dn-chip"><input type="radio" name="dn-n" value="20"><span>20</span></label>
  <label class="dn-chip"><input type="radio" name="dn-n" value="50"><span>50</span></label>
  <label class="dn-chip"><input type="radio" name="dn-n" value="100"><span>100</span></label>
  <label class="dn-chip dn-chip--otra"><input type="radio" name="dn-n" value="otra"><span>Otra cantidad</span></label>
</fieldset>
<div class="field dn-otra" id="dn-otra-box" hidden>
  <label for="dn-otra">¿Para cuántos niños? (número entero, mínimo 1)</label>
  <input id="dn-otra" type="number" inputmode="numeric" min="1" max="10000" step="1" placeholder="Ej.: 3">
</div>

<div class="dn-calc" aria-live="polite">
  <span class="dn-calc__l">Debes depositar:</span>
  <b class="dn-calc__v" id="dn-total">$24.990</b>
  <span class="dn-calc__d" id="dn-detalle">1 niño × $24.990</span>
</div>

<label class="check dn-mayor"><input type="checkbox" id="dn-mayor"> Quiero aportar un monto mayor</label>
<div class="field dn-mayor__box" id="dn-mayor-box" hidden>
  <label for="dn-mayor-monto">Monto total que vas a depositar</label>
  <div class="dn-money"><span aria-hidden="true">$</span><input id="dn-mayor-monto" inputmode="numeric" autocomplete="off" placeholder="24.990" aria-describedby="dn-mayor-hint"></div>
  <p class="dn-hint" id="dn-mayor-hint">Debe ser igual o mayor a $24.990. El excedente se destina al taller de verano.</p>
</div>

<p class="dn-fine">Los aportes inferiores a $24.990 no se asignan a esta campaña; se destinan a los fondos generales de la ONG y no son reembolsables.</p>
