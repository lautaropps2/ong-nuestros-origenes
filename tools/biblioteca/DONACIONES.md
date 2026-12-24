# Campaña de verano: donaciones

Se puede donar de dos formas, con el mismo formulario:

- En **nuestrosorigenes.cl/biblioteca**: el botón **Donar** de cada libro abre una ventana encima de la página con ese libro. Ahí se elige el **color** (si el libro tiene varios) y la **cantidad**, y salen los datos de la cuenta y el formulario. El Bazar lleva a esa misma ventana.
- En **nuestrosorigenes.cl/donar**: la página completa de la campaña, sin elegir libro.

Ambas reciben donaciones para la campaña *Regala un libro y el taller de verano a los niños de la residencia*. Cada $24.990 es un niño: 1 libro y su cupo en el taller de verano. No es una venta.

Así funciona para quien dona:

1. Elige el libro y su color (en la Biblioteca), cuántos niños quiere apoyar y ve cuánto debe depositar.
2. Deposita en la cuenta de la ONG (BancoEstado, Cuenta Vista).
3. Llena el formulario y sube el comprobante (JPG, PNG o PDF, hasta 5 MB).
4. Recibe un número, por ejemplo `NO-2026-000001`.
5. Con ese número y su email consulta el estado en la misma página (sección **Consulta tu donación**).

Las donaciones se revisan en **nuestrosorigenes.cl/admin/donaciones**. También se llega desde **/admin** con el botón verde **Donaciones** (abajo a la derecha).

## Dónde se guarda todo

Todo queda en el mismo repositorio **privado** de los pedidos (`ong-pedidos`), no en el sitio público:

- `donaciones.json`: una línea por donación, con N°, fecha y hora, nombre, email, teléfono, cantidad, monto esperado, monto declarado, fecha de la transferencia, estado y motivo.
- `comprobantes/`: los comprobantes, con el número de la donación como nombre.

Los comprobantes **no son públicos**. Solo se ven desde el panel, después de escribir la contraseña. Nada se borra solo: cada cambio queda en el historial de GitHub.

## Configurar la contraseña del panel (una sola vez, 3 minutos)

El token `PEDIDOS_TOKEN` ya está en Vercel, así que el formulario público funciona apenas se publica. Solo falta la contraseña del panel. Mientras no exista, **/admin/donaciones** muestra estos mismos pasos en vez de pedirla.

1. Piensa una contraseña larga, por ejemplo tres palabras y un número: `canelo-libro-verano-27`. Anótala en un lugar seguro.
2. Entra a <https://vercel.com> → proyecto **ong-nuestros-origenes** → **Settings → Environment Variables**.
3. **Key:** `DONACIONES_CLAVE`.
4. **Value:** la contraseña.
5. Deja marcados *Production*, *Preview* y *Development*, y aprieta **Save**.
6. Publica de nuevo el sitio: **Deployments** → los tres puntos del último → **Redeploy**.
7. Abre **nuestrosorigenes.cl/admin/donaciones** y entra con la contraseña.

La contraseña vive solo en Vercel. No está en el código ni en la página. Para cambiarla, edita la variable y vuelve a hacer **Redeploy**: las sesiones abiertas se cierran solas.

La sesión dura 12 horas o hasta cerrar la pestaña. Después de 10 intentos de entrar en 10 minutos, el panel pide esperar 10 minutos.

## Uso diario del panel

Arriba se ven seis números:

- **Total recaudado (verificado):** suma de las donaciones *Verificada*, *Libro comprado* y *Entregado a los niños*.
- **Libros financiados:** niños cubiertos por esas donaciones. Cada $24.990 completos es un libro.
- **Libros pendientes de pedir:** libros de donaciones *Verificada* que todavía no se le piden a la editorial. Cuando llega a 10 o más, el cuadro se pone verde y dice *Listo para el pedido semanal*. Debajo dice cuántos son de cada libro y color, para hacer el pedido a la editorial. Las donaciones hechas en /donar aparecen como *Sin libro elegido*.
- **Por verificar:** donaciones nuevas que falta revisar, con el monto declarado.
- **Libros comprados:** con cuántos ya se entregaron a los niños.
- **Rechazadas:** no suman en los totales.

### Revisar una donación nueva

1. En la columna **Comprobante** aprieta **Ver**. Se abre el comprobante.
2. Compáralo con la cartola de BancoEstado: monto, fecha y nombre.
3. Si el depósito llegó, aprieta **Marcar «Verificada»**.
4. Si no, aprieta **Rechazar…** y escribe el motivo, por ejemplo *No encontramos un depósito de $60.000 el 2 de diciembre*.
   - El motivo es obligatorio.
   - La persona lo ve cuando consulta su número.

También puedes cambiar el estado directo en la columna **Estado** de cada fila.

### Hacer el pedido semanal a la editorial

1. Cuando **Libros pendientes de pedir** llegue a 10 o más, haz el pedido a la editorial por esa cantidad.
2. En el panel aprieta **Seleccionar libros por pedir**. Se marcan todas las donaciones *Verificada* y abajo queda elegido **Libro comprado**.
3. Aprieta **Aplicar**.
4. Cuando los libros lleguen a la residencia, marca esas donaciones y aplica **Entregado a los niños**.

Las fechas de cada cambio se guardan solas. La persona ve el avance cuando consulta su número.

### Estados

| Estado | Qué significa |
|---|---|
| Pendiente de verificación | Recién enviada. Falta revisar el depósito. |
| Verificada | El depósito llegó. Cuenta para el total y para *Libros por pedir*. |
| Rechazada | No se encontró el depósito o no corresponde. Siempre lleva motivo. No suma. |
| Libro comprado | El libro ya se pidió a la editorial. |
| Entregado a los niños | El libro y el cupo ya están en la residencia. |

### Montos menores

Si alguien deposita menos de cantidad × $24.990, el formulario le avisa antes de enviar que los aportes menores van a los fondos generales de la ONG. Esas donaciones financian solo los libros completos que alcanzan; por ejemplo, $60.000 por 3 niños cuentan como 2 libros.

### Excel

**Descargar Excel** baja todas las donaciones guardadas desde la primera. El archivo trae dos hojas:

- *Donaciones:* una fila por donación, con el **libro y el color** elegidos, colores por estado, filtros en los títulos y la **miniatura del comprobante dentro de la fila**. Los PDF aparecen como enlace **Ver PDF en el panel**, que pide la contraseña antes de abrirse.
- *Resumen:* total recaudado, libros financiados, por pedir, comprados y entregados, donaciones por verificar y rechazadas. Abajo, la tabla **Libros por título y color** dice cuántos libros de cada uno hay financiados, por pedir, comprados y entregados.

Las horas salen en hora de Chile.

## Portada del libro

Mientras no haya portada, la página muestra un libro rojo dibujado con el texto *Libro + taller de verano*. Para poner la portada real:

1. Entra a **/admin** → **Biblioteca** → **Campaña de verano (donaciones)**.
2. En **Portada del libro** sube la imagen.
3. Aprieta **Publish**.

No uses fotos de la autora ni nada que sugiera que respalda la campaña.

## Términos y condiciones

El texto está en `tools/pages/_terminos-donacion.inc` y se usa en dos lugares: la ventana que se abre desde el formulario y la página **/terminos-donacion**. Si lo cambias, actualiza también la fecha de la última línea y vuelve a ejecutar `python tools/build.py`.

## Protecciones

- El botón **Enviar donación** se desactiva mientras se envía, así no se registra dos veces.
- Máximo 3 donaciones por email en una hora.
- Solo se aceptan archivos que de verdad sean JPG, PNG o PDF, hasta 5 MB. Las fotos grandes se achican solas antes de subir.
- La consulta pública pide número **y** email. Si no coinciden, responde lo mismo que si el número no existiera.
- La página no tiene códigos QR.

## Probar en el computador

```bash
python tools/build.py
node tools/biblioteca/dev_server.js
```

1. Abre <http://127.0.0.1:8765/donar> y haz una donación de prueba. Se guarda en memoria y se borra al cerrar el programa.
2. Abre <http://127.0.0.1:8765/admin/donaciones> y entra con la contraseña de prueba `clave-prueba`.

## Afiche de la campaña (ventana del Inicio y Noticias)

- Al abrir el **Inicio** sale una ventana grande con el afiche. Sale cada vez que alguien entra a la web o recarga la página. Si ya lo vio hace menos de 30 minutos y vuelve al Inicio desde otra página del sitio, no se repite.
- Para apagarla cuando termine la campaña: **/admin → Ventana del inicio** → desmarca «Mostrar la ventana al abrir el Inicio» → Publicar.
- El afiche también está en **Noticias** (arriba de todo), con el botón «Descargar afiche» para compartirlo por WhatsApp.
- El afiche está hecho en HTML para que se vea nítido. Sus textos están en `tools/pages/_afiche.inc`. Después de cambiarlos, corre `python tools/build.py`.
- La imagen original del afiche, la que se descarga, está en `assets/img/campanas/afiche-dona-un-libro.webp`.
