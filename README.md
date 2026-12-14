# BOT DE SERVICIOS

Bot independiente de WhatsApp para servicios, pagos, transferencias, deudores y ciclos.

**Stack:** Node.js 20+, Baileys, MongoDB Atlas y Express.  
**Producción:** Oracle Cloud VM con despliegue automático desde GitHub Actions.

## Comandos

- `!menu`
- `!activarbotservicios`
- `!pag NOMBRE`
- `!transferencia NOMBRE IMPORTE`
- `!deudores`
- `!pagados`
- `!listaservicios`
- `!cuenta nueva MONTO`
- `!cerrar ciclo`

Todos son de una palabra salvo las dos excepciones solicitadas: cuenta nueva y cerrar ciclo.

## Registro natural

Se acepta importe antes o después del nombre:

- `250 Juan`
- `Juan 250`
- `!250 Juan`

Para registrar un servicio y cobrarlo como efectivo en una sola operación, escribe el nombre primero, después el importe y al final `P`, `pag`, `paga`, `pagado`, `pág`, `pago` o `pagar`:

- `Juan Pérez 300 P`

El bot crea el servicio, lo marca como pagado y registra el movimiento de efectivo enlazado a ese servicio. Si no se escribe el comando de pago, el servicio permanece pendiente. Este atajo no registra transferencias.

Los importes se manejan en pesos enteros, sin centavos. Se normalizan acentos, mayúsculas y espacios para tolerar dictado y pequeñas variaciones. Las transferencias se guardan por su flujo específico y no entran en la suma de efectivo. Los deudores permanecen guardados hasta que se registra su pago.

## Corregir un pago registrado por error

- Responde al mensaje de confirmación del bot con `errorp` o `errorpago`.
- También puedes responder `errorp` a otro mensaje que mencione de forma inequívoca a la persona.
- O escribe `Nombre errorp` o `errorp Nombre`.

El pago más reciente de esa persona en la cuenta activa se deshace y los servicios vuelven a quedar pendientes en `deudores`.


## Recordatorios personales

El propietario puede crear recordatorios desde su chat privado con el bot. No necesitan signo de admiración: la palabra exacta `record` debe ir al inicio y el tiempo se separa del texto con dos puntos.

Ejemplos:

- `record 3 meses: recarga a Miguel` — envía un aviso cada mes, durante tres meses, y termina automáticamente.
- `record 4 semanas: llamar al proveedor` — envía un aviso semanal durante cuatro semanas.
- `record 5 días: revisar pagos` — envía un aviso diario durante cinco días.
- `record cada 24: pagar recibo` — se repite el día 24 de cada mes, indefinidamente.
- `record cada lunes: revisar pendientes` — se repite cada lunes.
- `record cada 15 días: revisar inventario` — se repite cada 15 días.
- `record en 3 meses: renovar contrato` — envía un único aviso dentro de tres meses.

El aviso se entrega por el chat privado del propietario y conserva la hora local en que se creó, usando la zona horaria `America/Mexico_City`. Los recordatorios se guardan en MongoDB y el programador retoma los avisos pendientes cuando WhatsApp vuelve a conectarse.

Administración:

- `records` — muestra recordatorios y sus números.
- `record pausar 2` — pausa el número 2.
- `record reanudar 2` — reactiva el número 2.
- `record cancelar 2` — cancela el número 2.

Solo el propietario puede crear, listar, pausar, reanudar o cancelar recordatorios, y únicamente desde su chat privado.

## MongoDB

El bot utiliza MongoDB Atlas para datos operativos y para persistir la sesión/llaves de Baileys. La sesión no depende del disco local de Oracle.

Variables requeridas:
- `MONGO_URI`
- `OWNER_PHONE`

Variables opcionales:
- `MONGO_DB_NAME` (por defecto `bot_servicios`)
- `COLLECTION_NAME` (por defecto `bot_servicios`)
- `MULTIPLIER_250` (por defecto `1`)
- `COMMAND_PREFIX` (por defecto `!`)
- `PORT` (Oracle: `3107`)

**Nunca subas `.env`, contraseñas, claves privadas ni archivos de sesión a GitHub.**

## Panel de vinculación de WhatsApp

El panel web permite vincular por:
1. Código QR actualizado automáticamente.
2. Código de vinculación: se escriben únicamente los 10 dígitos del celular mexicano. El servidor agrega automáticamente el prefijo `52` y, si WhatsApp rechaza ese formato, prueba el formato móvil histórico `521`. No se configura `PAIRING_PHONE` en el entorno.

El estado de conexión se actualiza automáticamente. El QR se genera localmente en el servidor; no se envía a servicios externos de generación de QR.

El panel de vinculación y sus endpoints son públicos: no solicitan usuario ni contraseña. El endpoint `/health` permanece disponible para comprobaciones internas.

## Oracle Cloud: instalación inicial

Repositorio: https://github.com/alpizar269708-crypto/bot-servicios

1. Crea una clave SSH Ed25519 en tu PC y registra su clave pública en el usuario `botdeploy` al ejecutar `deploy/oracle-setup.sh`.
2. Ejecuta el script de instalación inicial como root en una VM Ubuntu 22.04/24.04. Instala Node.js 20, prepara el usuario y directorio independientes, crea el servicio systemd y configura el puerto `3107`.
3. Copia las variables del bot a `/etc/bot-servicios.env` y conserva `PORT=3107`. No se requiere `PANEL_PASSWORD`. El archivo debe pertenecer a root y tener permisos `640`.
4. Agrega los secretos de GitHub Actions descritos abajo.
5. Inicia el servicio con `sudo systemctl enable --now bot-servicios`.

El instalador deja el servicio preparado, pero no inicia el bot hasta que MongoDB y `OWNER_PHONE` estén configurados. El número para vincular se introduce directamente en la página.

## Despliegue automático GitHub → Oracle

El workflow `.github/workflows/deploy-oracle.yml` se ejecuta al hacer push a `main` y también permite ejecución manual.

Configura estos secretos en **GitHub → Settings → Secrets and variables → Actions**:

- `ORACLE_HOST`: IP pública o hostname de Oracle.
- `ORACLE_USER`: `botdeploy`.
- `ORACLE_SSH_KEY`: clave privada SSH correspondiente a la pública instalada en Oracle.
- `ORACLE_KNOWN_HOSTS`: salida verificada de `ssh-keyscan -p 22 IP_DE_ORACLE` (o el puerto SSH real).
- `ORACLE_PORT`: puerto SSH (opcional; por defecto `22`).

Cada despliegue actualiza el checkout de `main`, instala dependencias de producción, reinicia solo `bot-servicios` y verifica `/health`. No reinicia los otros bots.

## Puerto y seguridad

- Puerto HTTP de la aplicación: **3107/TCP**.
- Escucha en `0.0.0.0`.
- Abre TCP 3107 en la regla de entrada de Oracle y en UFW si está activo.
- El panel es público y no pide contraseña. Protege el acceso de red al puerto y no compartas el QR ni el código de vinculación; cualquiera que pueda abrir el panel puede solicitar un intento de vinculación.
- Mantén el acceso SSH restringido y no compartas la clave privada.

## Menú de bultos, precios y cuenta temporal

- `menu`: muestra las tres secciones disponibles.
- `menu servicios`: comandos de servicios y pagos.
- `menutel`: teléfonos y usuarios.
- `menubultos`: lista de productos, consulta de precios y cuenta temporal.
- En mensaje privado, cualquier usuario puede usar `listap` para guardar productos. Envía una línea por producto con formato `CODIGO Descripción $Precio`, por ejemplo:
  `BC25K Becerra Crecimiento 25 Kilos $245`
  `CAGO25K Caballo el 7 leguas Golden 25 Kilos $305`
  Si se repite un código, se actualiza su descripción y precio.
- `precio CC25K` o `precio becerra crece`: busca por código o descripción y tolera coincidencias aproximadas.
- `cuenta`: abre una cuenta temporal en memoria durante un máximo de 10 minutos. Cada producto consultado agrega una unidad y actualiza el total; si hay varias coincidencias, pide elegir por número, código o descripción.
- `cerrarcuenta`: cierra la cuenta y muestra el detalle y total. Después de cada producto también puedes responder `sí` para cerrar o `no` para continuar. Las cuentas temporales no se guardan en MongoDB.
