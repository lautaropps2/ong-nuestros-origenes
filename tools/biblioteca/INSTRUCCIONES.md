# Biblioteca del Barrio: pedidos, QR y seguimiento

> **Desde el 3 de diciembre de 2026 los libros ya no se compran en /biblioteca.** El botón de cada libro dice **Donar** y abre encima la ventana de la campaña de verano, con color, cantidad, datos de la cuenta y formulario (guía en [DONACIONES.md](DONACIONES.md)). Esta guía sigue sirviendo para las compras anteriores: su seguimiento con QR y el panel **Pedidos de libros** funcionan igual.

Cada compra en **nuestrosorigenes.cl/biblioteca** recibe un código (por ejemplo `NAV-7K3M-Q9PX`) y **un solo código QR**, aunque sea de 1 o de 100 libros. El comprador elige la cantidad que quiera (hasta 5.000 libros por compra). Al escanearlo con el celular se abre la página de seguimiento: **Comprado → Enviado → Entregado en el hogar**.

El estado de cada compra se cambia en el panel: **nuestrosorigenes.cl/admin** → botón amarillo **Pedidos de libros** (abajo a la derecha), o directo en **nuestrosorigenes.cl/admin/pedidos**.

Los pedidos se guardan en un repositorio **privado** de GitHub (`ong-pedidos`), no en el sitio público. Ahí quedan el nombre, el correo y el teléfono de cada comprador.

Las donaciones de la campaña de verano (/donar) tienen su propio panel y su propia guía: [DONACIONES.md](DONACIONES.md).

## Conectar (una sola vez, unos 5 minutos)

Mientras esto no esté hecho, el botón "Comprar" envía el pedido por WhatsApp, sin código QR.

### 1. Crear el repositorio privado

1. Entra a <https://github.com/new> con la cuenta **lautaropps2**.
2. **Repository name:** `ong-pedidos`.
3. Marca **Private**.
4. Marca **Add a README file**.
5. Aprieta **Create repository**.

### 2. Crear el token para el sitio

1. Entra a <https://github.com/settings/personal-access-tokens/new>. Es un token *fine-grained*, no uno *classic*.
2. **Token name:** `pedidos-web`.
3. **Expiration:** elige una fecha después de que termine la campaña, por ejemplo 31-03-2027.
4. **Repository access:** elige **Only select repositories** y luego `ong-pedidos`.
5. **Permissions → Repository permissions → Contents:** elige **Read and write**.
6. Aprieta **Generate token** y copia el token.
   - Empieza con `github_pat_`.
   - Solo se muestra una vez.
   - No lo compartas con nadie, ni por chat.

### 3. Pegar el token en Vercel

1. Entra a <https://vercel.com> → proyecto **ong-nuestros-origenes** → **Settings → Environment Variables**.
2. **Key:** `PEDIDOS_TOKEN`.
3. **Value:** el token que copiaste.
4. Deja marcados *Production*, *Preview* y *Development*, y aprieta **Save**.
5. Publica de nuevo el sitio: **Deployments** → los tres puntos del último → **Redeploy**.

Para probar, compra un libro en /biblioteca. Debe aparecer el QR y el pedido debe verse en /admin/pedidos.

## Uso diario (panel → Pedidos de libros)

- **Entrar:** usa la misma cuenta de GitHub del panel. Solo pueden entrar quienes pueden publicar en el sitio.
- **Cambiar el estado:** en la columna **Estado** elige el estado del libro. Se guarda solo.
  - *Comprado:* cuando confirmes el pago.
  - *Enviado:* cuando el libro salga a la residencia.
  - *Entregado:* cuando llegue a la residencia.
  - Las fechas se anotan solas.
  - El QR del comprador muestra el cambio en menos de un minuto.
- **Varios libros a la vez:** marca las casillas de la izquierda y abajo elige **Marcar: …** → **Aplicar**.
- **Meta:** solo cuentan los libros *Comprado*, *Enviado* o *Entregado*. Los *Pendiente de pago* no suman, así que nadie puede inflar la meta con compras falsas.
- **Excel:** **Excel completo (desde el inicio)** descarga todas las compras guardadas desde la primera. **Excel últimos 7 días** descarga solo las de la última semana. El archivo trae 4 hojas con colores y filtros (las flechitas de los títulos sirven para ordenar o filtrar):
  - *Pedidos* (se abre primero): una fila por compra con N°, fecha, **nombre, contacto** (teléfono y correo), **libro, color, cantidad**, **estado de pago** (*Pendiente*, *Pagado* o *Anulado*), **entrega** (*Esperando pago*, *Por enviar*, *Enviado* o *Entregado*) y código. Las anuladas aparecen en gris y no se suman en el total.
  - *Resumen:* totales de la campaña, avance de la meta y libros por título y color.
  - *Por día:* compras y libros de cada día.
  - *Detalle:* todos los datos guardados de cada compra (código, comuna, residencia, notas y fechas de pago, envío y entrega).
- **Los pedidos no se borran solos:** quedan guardados para siempre en el repositorio privado `ong-pedidos`, sin importar cuánto tiempo pase. Cada cambio queda además en el historial de GitHub, así que incluso una compra eliminada con el tacho de basura se puede recuperar desde ahí.
- **QR de un pedido:** el botón **QR** de cada fila sirve para:
  - descargar la imagen del QR,
  - copiar el enlace de seguimiento,
  - enviárselo al comprador por WhatsApp.
- **Residencia y notas:** son internas y nunca se muestran en el seguimiento público. El público solo ve el nombre corto ("Lucía M."), el libro, el color y las fechas.

## Probar en el computador (sin GitHub ni Vercel)

```bash
python tools/build.py
node tools/biblioteca/dev_server.js
```

Abre <http://127.0.0.1:8765/biblioteca>. Los pedidos quedan en memoria y se borran al cerrar el programa.

Para entrar al panel de prueba, abre <http://127.0.0.1:8765/admin/pedidos>. En la consola del navegador ejecuta `sessionStorage.setItem("pedidos-token","admin-test")` y recarga la página.
