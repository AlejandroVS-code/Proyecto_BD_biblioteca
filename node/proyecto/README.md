# API de la biblioteca (Hito 5, parte B)

API REST en Node.js (Express 5) sobre el esquema `biblioteca`. Cada petición se ejecuta en PostgreSQL con **el rol del perfil de quien inició sesión**; las reglas de negocio las valida la base, y la API traduce sus errores a códigos HTTP. Está construida a partir del ejemplo de S26.

## Cómo levantarla

Desde `entorno-docker/`:

```bash
# 1. La base, en este orden (si 01 a 03 ya están cargados, desde el tercer comando)
docker compose exec postgres psql -U curso -d curso -f /scripts/vistas-funciones-api.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/roles.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/cuentas-prueba.sql

# 2. El código: copiar el CONTENIDO de esta carpeta en node/proyecto/
#    (package.json debe quedar en node/proyecto/package.json; el "/." final
#    copia el contenido y no la carpeta)
cp -R <ruta>/. node/proyecto/

# 3. Arrancar (o reiniciar) el contenedor: hace npm install y npm run dev
docker compose up -d node
docker compose restart node
docker compose logs -f node
```

En los logs debe aparecer:

```
Verificando las conexiones a PostgreSQL...
  autenticador  → rol biblio_autenticador
  lector        → rol biblio_lector
  bibliotecario → rol biblio_bibliotecario
  administrador → rol biblio_administrador
  auditor       → rol biblio_auditor
API en http://localhost:3000  ·  documentación en http://localhost:3000/docs
```

Si aparece `No se pudo conectar el perfil ...`, falta correr `roles.sql`. La API se niega a arrancar si algún perfil se conecta como superusuario.

## Cómo probarla

- **En el navegador:** `http://localhost:3000/docs` (Scalar). Hacer `POST /login`, copiar el token, pegarlo en la autenticación (*Bearer*) y probar las demás rutas con "Test Request".
- **Con la colección:** [`pruebas.http`](pruebas.http), en VS Code con la extensión REST Client. Se ejecuta **en orden, de arriba abajo**, y cada petición anota el estado que debe devolver (`→ 201`). Usa datos al azar, así que se puede repetir. Para los casos de mora necesita `datos-prueba.sql` cargado.
- **Con curl:**

  ```bash
  curl -s localhost:3000/login -H 'Content-Type: application/json' \
       -d '{"usuario":"marta","contrasena":"biblioteca2026"}'
  # copiar el token
  curl -s 'localhost:3000/libros?q=borges' -H 'Authorization: Bearer <token>'
  ```

### Cuentas de prueba

| Perfil | Usuario | Contraseña |
|---|---|---|
| administrador | `jorge` | `biblioteca2026` |
| bibliotecario | `marta` | `biblioteca2026` |
| auditor | `lucia` | `biblioteca2026` |
| lector | su documento (p. ej. `1000000001`) | su documento (contraseña inicial) |

## Endpoints

Sin token responden **401**; con un perfil que no corresponde, **403**.

| Método y ruta | Perfil | Qué hace | Respuestas |
|---|---|---|---|
| `POST /login` | — | Inicia sesión y devuelve el token | 200, 400, 401 |
| `POST /logout` | cualquiera | Cierra la sesión | 204 |
| `GET /libros?q=` | lector, bibliotecario | Catálogo (título, autor o categoría) | 200 |
| `GET /libros/{isbn}` | lector, bibliotecario | Un libro activo | 200, 404 |
| `POST /libros` | bibliotecario | Registra libro y copias (`ejemplares`, por defecto 1) | 201, 400, 409 |
| `PUT /libros/{isbn}` | bibliotecario | Modifica título, autor, categoría, año, editorial | 200, 400, 404 |
| `DELETE /libros/{isbn}` | bibliotecario | Baja (inactiva, no borra) | 204, 404 |
| `GET /libros/{isbn}/ejemplares` | bibliotecario | Copias del libro y su disponibilidad | 200, 404 |
| `POST /libros/{isbn}/ejemplares` | bibliotecario | Agrega copias (`cantidad`) | 201, 400, 404 |
| `PATCH /ejemplares/{id}` | bibliotecario | Cambia la condición física (bueno, dañado, perdido) | 200, 400, 404 |
| `GET /lectores?q=` | bibliotecario | Lista de lectores con su mora | 200 |
| `GET /lectores/{documento}` | bibliotecario | Un lector | 200, 404 |
| `POST /lectores` | bibliotecario | Registra un lector (contraseña inicial = documento) | 201, 400, 409, 422 |
| `PUT /lectores/{documento}` | bibliotecario | Modifica sus datos | 200, 400, 404, 409, 422 |
| `DELETE /lectores/{documento}` | bibliotecario | Baja (inactiva la cuenta y cierra sus sesiones) | 204, 404 |
| `GET /prestamos?abiertos=&documento=` | bibliotecario | Préstamos con lector, libro, estado y mora | 200, 400 |
| `POST /prestamos` | bibliotecario | Registra un préstamo (`documento`, `id_ejemplar`) | 201, 400, 404, 422 |
| `POST /prestamos/{id}/devolucion` | bibliotecario | Registra la devolución (`estado_ejemplar`, por defecto bueno) | 200, 400, 404, 422 |
| `GET /mis-prestamos` | lector | Su propio historial | 200 |
| `GET /reportes` | auditor | Lista de reportes | 200 |
| `GET /reportes/{nombre}` | auditor | `top-libros`, `lectores-que-mas-leen`, `morosos`, `avisos-mora` | 200, 404 |
| `GET /cuentas` | administrador | Cuentas de bibliotecario | 200 |
| `GET /cuentas/{id}` | administrador | Una cuenta | 200, 400, 404 |
| `POST /cuentas` | administrador | Crea una cuenta de bibliotecario | 201, 400, 409, 422 |
| `PUT /cuentas/{id}` | administrador | Modifica sus datos | 200, 400, 404, 409, 422 |
| `PATCH /cuentas/{id}` | administrador | Activa o desactiva (`activa`: true o false) | 200, 400, 404 |

### Códigos de error

Todo error es JSON: `{ "error": "mensaje", "detalle": "..." }` (el `detalle` solo en errores de restricciones de la base).

| Código | Cuándo |
|---|---|
| 400 | Falta un campo, tiene un tipo equivocado, un id no es número, o una restricción de la tabla lo rechaza (ISBN sin 13 dígitos, año fuera de rango, estado inválido) |
| 401 | Sin token, token inválido o credenciales incorrectas |
| 403 | El perfil no puede hacer la operación |
| 404 | No existe el recurso (libro, lector, ejemplar, préstamo, cuenta, reporte) |
| 409 | Valor repetido (ISBN, documento, correo, usuario) |
| 422 | Una regla de negocio de la base lo impide (lector en mora, copia prestada o dañada, correo inválido...). El mensaje es el del procedimiento |
| 500 | Error inesperado del servidor (el detalle solo se escribe en el log) |

## Estructura

```
package.json         dependencias con versión exacta; "dev" usa nodemon
public/index.html    aquí va la GUI (mismo origen que la API: sin CORS)
pruebas.http         colección de pruebas
src/
  app.js             arma Express: JSON, documentación, rutas, 404, errores
  db.js              un pool por perfil, cada uno con su rol; helper de transacciones
  auth.js            POST /login, POST /logout y el middleware requiere(...)
  validar.js         validación de la forma de los datos (400) y el error con código HTTP
  errores.js         errores de PostgreSQL (SQLSTATE) → códigos HTTP
  openapi.js         definición general de OpenAPI (esquemas, respuestas comunes)
  rutas/
    libros.js        libros, ejemplares
    lectores.js      lectores
    prestamos.js     préstamos, devoluciones, /mis-prestamos
    reportes.js      los cuatro reportes del auditor
    cuentas.js       cuentas de bibliotecario
```

## Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `PGHOST`, `PGPORT`, `PGDATABASE` | `localhost`, `5432`, `curso` | Servidor y base (el entorno Docker ya las define) |
| `DB_USUARIO_<PERFIL>`, `DB_CLAVE_<PERFIL>` | Los roles `biblio_*` de `roles.sql` | Rol y contraseña de cada perfil: `AUTENTICADOR`, `LECTOR`, `BIBLIOTECARIO`, `ADMINISTRADOR`, `AUDITOR` |
| `PORT` | `3000` | Puerto de la API |

`PGUSER` y `PGPASSWORD` (en el entorno valen `curso`, superusuario) **no se usan** a propósito.

## Decisiones de diseño

- **Un pool por perfil.** `requiere(...)` deja en `req.db` el pool del rol de quien inició sesión. Si una ruta se programa mal, la base responde `permission denied` (403) en vez de obedecer.
- **Las reglas están en la base.** Préstamos, devoluciones, lectores y cuentas se escriben llamando a los procedimientos (`CALL registrar_prestamo`, `crear_lector`...), nunca con `INSERT` directo. La API solo valida la *forma* (`validar.js`): que venga el campo y sea del tipo correcto.
- **Quien registra es la sesión.** Los procedimientos reciben `p_id_registra` y no comprueban que sea quien llama, así que la API pasa siempre `req.sesion.id_usuario` y nunca un id del cuerpo.
- **Consultas parametrizadas siempre** (`$1`, `$2`, …). Nunca se pega un dato del cliente al texto del SQL. Los nombres de reportes salen de una lista cerrada.
- **Operaciones de varios pasos, en una transacción** (`enTransaccion` en `db.js`): crear libro con sus copias, y préstamo y devolución con su verificación. Si algo falla, no queda nada a medias.
- **Un préstamo bloquea la copia** (`SELECT ... FOR UPDATE`). Sin eso, dos préstamos simultáneos de la misma copia pasaban los dos la validación de la base y los dos se creaban.
- **Contraseñas con bcrypt** (costo 10): el hash lo calcula la API y la base solo comprueba que tenga forma de hash. Al iniciar sesión, un usuario inexistente se compara contra un hash falso para no delatar por el tiempo de respuesta qué usuarios existen.
- **Bajas como inactivación.** Libros, lectores y cuentas no se borran: se marcan inactivos y se conserva el historial. Al desactivar un lector o una cuenta se cierran sus sesiones abiertas.
- **Sesión simple.** Token aleatorio en memoria; se pierde al reiniciar el servidor (con `npm run dev`, cada vez que se guarda un archivo). El proyecto no pide JWT.
- **Fechas como texto.** `db.js` entrega las columnas `date` como `'2026-12-01'` y los conteos como números (el driver los trae como texto).

## Límites conocidos

- **No hay máximo de préstamos por lector:** `registrar_prestamo` no tiene esa regla, y la API no la inventa. Si el documento del proyecto la exige, va en el procedimiento.
- **El bloqueo de la copia está en la API, no en la base.** Un `INSERT` directo desde otra herramienta seguiría pudiendo duplicar préstamos. Para blindar también la base, `validar_prestamo` (en `03_programacion.sql`) puede bloquear la fila de la copia al empezar: `PERFORM 1 FROM ejemplar WHERE id_ejemplar = NEW.id_ejemplar FOR UPDATE;`.
- **Sin límite de intentos de login.**
- **Contraseña inicial de los lectores = su documento:** válido para el curso, no para un servidor real.
