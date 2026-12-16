# SISTEMA DE GESTIÓN DE BIBLIOTECA: S14, S16, S19, S20, S22, S25 y S26 / Hitos 2, 3, 4, 5 y 6: Esquema, carga desde CSV, reportes, normalización, lógica en la base de datos, roles, API REST e interfaz de usuario

**Asignatura:** Bases de Datos (750006C), Universidad del Valle
**Sesiones 14, 16, 19, 20, 22, 25 y 26** · Grupo 2

## Inicio rápido

**Requisitos:** Git y Docker Desktop (con Docker Compose). Puertos libres: 5432, 5050 y 3000.

```bash
git clone https://github.com/AlejandroVS-code/Proyecto_BD_biblioteca.git
cd Proyecto_BD_biblioteca

# 1. Levantar base de datos, pgAdmin y API/GUI. El esquema, los roles y las cuentas se crean solos.
docker compose up -d

# 2. Importar los datos semilla (libros, lectores y préstamos de prueba), en este orden
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-libros.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-lectores.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql

# 3. Esperar a que la API arranque (la primera vez instala dependencias)
docker compose logs -f node
```

| Servicio | Dirección | Acceso |
|---|---|---|
| Aplicación web (GUI) | http://localhost:3000 | `marta`, `jorge` o `lucia` / `biblioteca2026` |
| Documentación de la API | http://localhost:3000/docs | token obtenido con `POST /login` |
| pgAdmin | http://localhost:5050 | contraseña de la base: `curso` |

Los CSV semilla están en `postgres/scripts/datos/`. Para empezar de cero: `docker compose down`, borrar `postgres/data/` y repetir los pasos. La presentación del proyecto es [`presentacion_Final_Grupo02.pdf`](presentacion_Final_Grupo02.pdf).

## Integrantes del equipo

| Nombre del estudiante   | Código       |
| ----------------------- | ------------ |
| Alejandro Valencia      | 2515411-2724 |
| Nicolas Velasco         | 2521994-2724 |
| María Alejandra Pizarro | 2519474-2724 |
| Daniel Toro             | 2521005-2724 |

## Qué contiene este repositorio

El esquema de la biblioteca como script de arranque del entorno Docker y la carga de los CSV semilla (libros y lectores), incluidos los archivos con errores intencionales. La carga sigue el patrón **tabla de paso → validación → tabla final → bitácora de rechazos**, todo dentro de una transacción. Para S16 incluye además los datos de prueba y los cuatro reportes de préstamos (más prestados, lectores que más leen, morosos y préstamos en mora), con su tabla de verificación. Para S19 y S20 (Hito 3) incluye el análisis de normalización del esquema, el esquema ya normalizado, la migración `normalizacion.sql` que lleva una base del Hito 2 a ese esquema y el documento de normalización. Para S22 (Hito 4) incluye la lógica de negocio dentro de la base: dos funciones de apoyo, el trigger `prestamo_validar_trg` y los procedimientos `registrar_prestamo` y `registrar_devolucion` (`programacion.sql`), con sus pruebas (`pruebas-programacion.sql`) y la salida de esas pruebas. Para S25 y S26 (Hito 5) incluye la seguridad y la API: las vistas, funciones y procedimientos que la API puede llamar (`vistas-funciones-api.sql`), un rol de PostgreSQL por perfil con privilegios mínimos (`roles.sql`) con su batería de 93 pruebas (`pruebas-permisos.sql`), las cuentas de prueba con contraseña bcrypt (`cuentas-prueba.sql`) y la API REST en Node.js (Express) con documentación OpenAPI y su colección de pruebas (`pruebas.http`). Para el Hito 6 incluye la interfaz de usuario web (`node/proyecto/public/`), hecha con HTML, CSS y JavaScript y servida por la misma API: una pantalla de inicio de sesión (`index.html`) y un panel (`panel.html`) que muestra las opciones según el perfil. La interfaz no se conecta a PostgreSQL: todo lo hace por HTTP contra la API.

| Perfil | Qué puede hacer en la interfaz |
|---|---|
| Lector | Consultar el catálogo y ver sus préstamos |
| Bibliotecario | Gestionar el catálogo, los ejemplares, los lectores y los préstamos |
| Administrador | Gestionar las cuentas |
| Auditor | Consultar los reportes |

Para usarla, seguir el [Inicio rápido](#inicio-rápido) y abrir `http://localhost:3000`.

## Estructura

```
.
├── README.md
├── presentacion_final.pdf           # presentación del proyecto
├── pgadmin/servers.json              # conexión precargada de pgAdmin
├── docker-compose.yml
├── postgres/
│   ├── init/
│   │   ├── 01_esquema.sql              # esquema normalizado, Hito 3 (corre solo con la base vacía)
│   │   ├── 02_roles.sql                # los 4 perfiles: lector, bibliotecario, administrador, auditor
│   │   ├── 03_programacion.sql         # Hito 4: funciones, procedimientos y trigger (copia de programacion.sql)
│   │   ├── 04_vistas-api.sql           # Hito 5: vistas, funciones y procedimientos de la API (copia de vistas-funciones-api.sql)
│   │   ├── 05_roles.sql                # Hito 5: roles de PostgreSQL por perfil y sus permisos (copia de roles.sql)
│   │   └── 06_cuentas-prueba.sql       # Hito 5: cuentas jorge, marta y lucia con bcrypt (copia de cuentas-prueba.sql)
│   └── scripts/
│       ├── carga-libros.sql
│       ├── carga-lectores.sql
│       ├── prueba-sin-regla-titulo.sql # copia modificada de carga-libros.sql con una regla comentada
│       ├── datos-prueba.sql            # préstamos de prueba para los 8 casos (parte B de S16)
│       ├── reportes.sql                # los cuatro reportes con sus decisiones (parte B de S16)
│       ├── normalizacion.sql           # migración del Hito 3: de la base del Hito 2 a la normalizada (S20)
│       ├── programacion.sql            # Hito 4: funciones, procedimientos y trigger (se puede repetir) (S22)
│       ├── pruebas-programacion.sql    # Hito 4: casos que deben pasar y casos que deben fallar (S22)
│       ├── vistas-funciones-api.sql    # Hito 5: vistas, funciones y procedimientos que llama la API (S25)
│       ├── roles.sql                   # Hito 5: los 5 roles de PostgreSQL y la matriz de permisos; se puede repetir (S25)
│       ├── cuentas-prueba.sql          # Hito 5: cuentas de prueba del personal (S25)
│       ├── pruebas-permisos.sql        # Hito 5: batería de 93 pruebas de permisos, termina en ROLLBACK (S25)
│       └── datos/                      # CSV semilla, CSV propio y CSV de la prueba
├── node/
│   └── proyecto/                       # Hito 5: la API REST (S26); el servicio node de Docker monta esta carpeta
│       ├── package.json                # dependencias con versión exacta; "dev" usa nodemon
│       ├── README.md                   # detalle de la API: endpoints, errores, decisiones y límites
│       ├── pruebas.http                # colección de pruebas por perfil (REST Client de VS Code)
│       ├── public/index.html           # GUI del Hito 6 (index.html, panel.html, app.js y styles.css)
│       └── src/
│           ├── app.js                  # arma Express: JSON, documentación, rutas, 404, errores
│           ├── db.js                   # un pool de conexiones por perfil, cada uno con su rol
│           ├── auth.js                 # POST /login, POST /logout y el middleware requiere(...)
│           ├── validar.js              # valida la forma de los datos (400)
│           ├── errores.js              # errores de PostgreSQL (SQLSTATE) → códigos HTTP
│           ├── openapi.js              # definición general de OpenAPI
│           └── rutas/                  # libros, lectores, prestamos, reportes y cuentas
├── entregas/
│   ├── S16/
│   │   ├── consultas.sql               # las 11 consultas de la parte A (esquema tienda)
│   │   └── verificacion-parte-b.md     # tabla de verificación de la parte B
│   ├── S19/
│   │   └── parte-b-normalizacion.md    # análisis de normalización del esquema del proyecto (antes del Hito 3)
│   └── S20/
│       └── hito3-normalizacion.md      # documento de normalización (Hito 3)
└── docs/
    └── salidas/                        # salida de psql de cada carga, de la migración y de las pruebas
        ├── 01-libros-limpio.txt
        ├── 02-libros-con-errores.txt
        ├── 03-lectores-con-errores.txt
        ├── 04-csv-propio.txt
        ├── 05-prueba-ultima-linea-defensa.txt
        ├── 06-reportes-parte-b.txt     # reportes sobre una base creada con el init del Hito 3 (S16)
        ├── 07-migracion-hito3.txt      # salida de la migración normalizacion.sql (Hito 3)
        ├── 08-reportes-hito3.txt       # reportes sobre la base ya migrada (Hito 3)
        ├── 09-pruebas-programacion-hito4.txt  # pruebas de funciones, procedimientos y trigger (Hito 4)
        └── 10-pruebas-permisos-hito5.txt      # batería de 93 pruebas de permisos de los roles (Hito 5)
```

## Guía de ejecución

### 1. Inicialización del entorno (Docker)

El esquema y los roles se ejecutan automáticamente al levantar PostgreSQL con la carpeta de datos vacía. Desde el Hito 4 corre también `03_programacion.sql` y desde el Hito 5 `04_vistas-api.sql`, `05_roles.sql` y `06_cuentas-prueba.sql` (sección 7).

```bash
# Reiniciar contenedores y limpiar datos antiguos
docker compose down
rm -rf postgres/data/*        # en PowerShell: Remove-Item -Recurse -Force postgres\data\*

# Levantar PostgreSQL
docker compose up -d postgres

# Confirmar las tablas del esquema y los 4 roles
docker compose exec postgres psql -U curso -d curso -c '\dt biblioteca.*'
docker compose exec postgres psql -U curso -d curso -c 'SELECT nombre FROM biblioteca.rol;'
```

### 2. Ejecución de las cargas desde psql

Los scripts se corren a mano dentro del contenedor. Sin `-v archivo=...` cargan el CSV limpio por defecto.

```bash
# 1. Libros limpio
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-libros.sql

# 2. Libros con errores a propósito
docker compose exec postgres psql -U curso -d curso \
  -v archivo=/scripts/datos/libros_semilla_con_errores.csv \
  -f /scripts/carga-libros.sql

# 3. Lectores limpio (debe ir antes del de errores: este repite un documento ya cargado)
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-lectores.sql

# 4. Lectores con errores
docker compose exec postgres psql -U curso -d curso \
  -v archivo=/scripts/datos/lectores_semilla_con_errores.csv \
  -f /scripts/carga-lectores.sql

# 5. Nuestro CSV propio
docker compose exec postgres psql -U curso -d curso \
  -v archivo=/scripts/datos/libros_propio.csv \
  -f /scripts/carga-libros.sql

# 6. Ver la bitácora de rechazos
docker compose exec postgres psql -U curso -d curso \
  -c 'SELECT archivo, linea, motivo FROM carga.rechazo_carga ORDER BY id_rechazo;'
```

### 3. Datos de prueba y reportes (S16)

Requiere haber corrido antes las cargas limpias de libros y lectores (pasos 1 y 3 de la sección anterior). `datos-prueba.sql` se puede repetir: borra lo que insertó antes y lo vuelve a crear.

```bash
# 1. Datos de prueba (29 préstamos que cubren los 8 casos)
docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql

# 2. Los cuatro reportes (-P pager=off evita que psql abra el paginador y corte la salida)
docker compose exec postgres psql -U curso -d curso -P pager=off -f /scripts/reportes.sql

# 3. Guardar la salida como evidencia (en PowerShell; cmd /c conserva las tildes)
cmd /c "docker compose exec -T postgres psql -U curso -d curso -P pager=off -f /scripts/reportes.sql > docs\salidas\06-reportes-parte-b.txt"
```

### 4. Guardar la salida de cada carga (`docs/salidas/`)

Los archivos `01` a `05` de `docs/salidas/` se generan con la base recién creada (sección 1), en este orden. `cmd /c` guarda el texto tal como lo entrega `psql` y conserva las tildes; con `Out-File` salen dañadas. La salida `06` se guarda con el comando de la sección 3, las salidas `07` y `08` con los comandos de la sección 5, la `09` con el de la sección 6 y la `10` con el de la sección 7.

```powershell
New-Item -ItemType Directory -Force docs\salidas

# 01: libros limpio
cmd /c "docker compose exec -T postgres psql -U curso -d curso -f /scripts/carga-libros.sql > docs\salidas\01-libros-limpio.txt"

# 02: libros con errores
cmd /c "docker compose exec -T postgres psql -U curso -d curso -v archivo=/scripts/datos/libros_semilla_con_errores.csv -f /scripts/carga-libros.sql > docs\salidas\02-libros-con-errores.txt"

# lectores limpio (hay que correrlo antes del de errores; su salida no se guarda)
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-lectores.sql

# 03: lectores con errores
cmd /c "docker compose exec -T postgres psql -U curso -d curso -v archivo=/scripts/datos/lectores_semilla_con_errores.csv -f /scripts/carga-lectores.sql > docs\salidas\03-lectores-con-errores.txt"

# 04: CSV propio
cmd /c "docker compose exec -T postgres psql -U curso -d curso -v archivo=/scripts/datos/libros_propio.csv -f /scripts/carga-libros.sql > docs\salidas\04-csv-propio.txt"

# 05: última línea de defensa (después de la 04; 2>&1 captura también el ERROR)
cmd /c "docker compose exec -T postgres psql -U curso -d curso -v archivo=/scripts/datos/prueba_titulo_vacio.csv -f /scripts/prueba-sin-regla-titulo.sql > docs\salidas\05-prueba-ultima-linea-defensa.txt 2>&1"
```

`prueba-sin-regla-titulo.sql` es una copia modificada de `carga-libros.sql` que ya trae comentada la regla `WHEN titulo = ''`. Para leer un archivo guardado sin que PowerShell dañe las tildes: `Get-Content docs\salidas\02-libros-con-errores.txt -Encoding UTF8`.

### 5. Hito 3: esquema normalizado y migración (S20)

Desde el Hito 3, `01_esquema.sql` crea el esquema ya normalizado: una base nueva (sección 1) no necesita nada más. `normalizacion.sql` solo sirve para llevar una base **que ya tiene el esquema del Hito 2** al esquema nuevo, y no se puede correr dos veces sobre la misma base (la segunda vez `prestamo.estado` ya no existe).

**Probar el init sin borrar la base del grupo.** Se crea una base aparte, se corren ahí `01_esquema.sql` y `02_roles.sql` y se borra. Ojo: `01_esquema.sql` empieza con `DROP SCHEMA biblioteca CASCADE`, así que nunca debe correrse contra `curso` si tiene datos.

```bash
docker compose exec postgres psql -U curso -d curso -c "CREATE DATABASE prueba_init;"
docker compose exec postgres psql -U curso -d prueba_init -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/01_esquema.sql
docker compose exec postgres psql -U curso -d prueba_init -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/02_roles.sql

# Tablas, las tres vistas y los 4 roles
docker compose exec postgres psql -U curso -d prueba_init -c '\dt biblioteca.*' -c '\dv biblioteca.*' -c 'SELECT nombre FROM biblioteca.rol;'

docker compose exec postgres psql -U curso -d curso -c "DROP DATABASE prueba_init;"
```

**Reproducir la migración (salidas 07 y 08).** La migración parte de la base tal como quedó en el Hito 2, con `prestamo.estado` y con `ejemplar.estado` en `'disponible'` o `'prestado'`. Esa versión de `01_esquema.sql`, de las cargas y de `datos-prueba.sql` está en el tag `hito2` (`git push origin hito2` lo sube al repositorio). La versión nueva de `datos-prueba.sql` ya no llena `prestamo.estado` y no sirve sobre el esquema viejo. Antes de empezar, dejar todo lo del Hito 3 guardado con `git commit` en la rama `hito3`.

```powershell
git switch hito3
docker compose down
git switch --detach hito2          # trae init/ y scripts/ del Hito 2
Remove-Item -Recurse -Force postgres\data\*
docker compose up -d --wait postgres   # el init del Hito 2 crea el esquema con prestamo.estado
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-libros.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/carga-lectores.sql
docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql
git switch hito3                   # vuelve a la versión del Hito 3 (trae normalizacion.sql)
cmd /c "docker compose exec -T postgres psql -U curso -d curso -P pager=off -f /scripts/normalizacion.sql > docs\salidas\07-migracion-hito3.txt 2>&1"
```

En la salida 07, antes de migrar, deben verse `disponible`/`f` = 86 y `prestado`/`t` = 8 (E4), `devuelto` = 21 y `en_uso` = 8 (E5), y 32 libros, 94 ejemplares, 29 préstamos y 21 devoluciones. Son los conteos de la semilla, por eso la migración se corre **antes** de cargar `libros_propio.csv`. Si alguna verificación falla, el script se detiene y no guarda nada. Después de migrar se comprueba que los reportes siguen igual (esperado: 22, 2, 3 y 4 filas) y se guarda la salida 08:

```powershell
docker compose exec postgres psql -U curso -d curso -f /scripts/datos-prueba.sql
cmd /c "docker compose exec -T postgres psql -U curso -d curso -P pager=off -f /scripts/reportes.sql > docs\salidas\08-reportes-hito3.txt"
```

La salida 06 (reportes sobre una base creada desde el init del Hito 3) y la 08 (reportes sobre la base migrada) deben ser iguales: así se comprueba que migrar y crear desde cero llevan al mismo resultado.

**Medir la consulta del catálogo** (la que justifica no desnormalizar; el resultado está en el documento del Hito 3, sección 5):

```bash
docker compose exec postgres psql -U curso -d curso -P pager=off -c 'EXPLAIN ANALYZE SELECT * FROM biblioteca.libro_disponibilidad;'
```

### 6. Hito 4: funciones, procedimientos y trigger (S22)

`postgres/init/03_programacion.sql` es una copia idéntica de `postgres/scripts/programacion.sql`. En una base nueva (sección 1) corre solo, después de `01_esquema.sql` y `02_roles.sql`, así que el trigger ya queda activo antes de cargar cualquier dato. En una base que ya existe, se aplica a mano; `programacion.sql` se puede correr cuantas veces se quiera (usa `CREATE OR REPLACE` y `DROP TRIGGER IF EXISTS`):

```bash
docker compose exec postgres psql -U curso -d curso -v ON_ERROR_STOP=1 -f /scripts/programacion.sql
```

**Probar el init con el archivo nuevo.** Igual que en la sección 5, en una base aparte (`01_esquema.sql` empieza con `DROP SCHEMA biblioteca CASCADE`, así que nunca debe correrse contra `curso` si tiene datos):

```bash
docker compose exec postgres psql -U curso -d curso -c "CREATE DATABASE prueba_init;"
docker compose exec postgres psql -U curso -d prueba_init -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/01_esquema.sql
docker compose exec postgres psql -U curso -d prueba_init -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/02_roles.sql
docker compose exec postgres psql -U curso -d prueba_init -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/03_programacion.sql

# Las funciones, los procedimientos y el trigger
docker compose exec postgres psql -U curso -d prueba_init -c '\df biblioteca.*' -c "SELECT tgname, tgrelid::regclass FROM pg_trigger WHERE NOT tgisinternal;"

docker compose exec postgres psql -U curso -d curso -c "DROP DATABASE prueba_init;"
```

**Correr las pruebas.** Requiere haber corrido antes las cargas limpias de libros y lectores (pasos 1 y 3 de la sección 2). `pruebas-programacion.sql` corre `datos-prueba.sql` al empezar y al terminar, así que se puede repetir y deja la base como estaba:

```bash
docker compose exec postgres psql -U curso -d curso -P pager=off -f /scripts/pruebas-programacion.sql
```

Las pruebas provocan 8 errores a propósito; en cada uno el `ERROR` es el resultado esperado (el caso debe fallar). Los casos válidos terminan en `CALL` o `INSERT 0 1`.

| Sección | Caso que debe fallar | Mensaje esperado |
|---|---|---|
| 2. `registrar_prestamo` | Lector en mora | `El lector N tiene prestamos en mora y no puede solicitar nuevos prestamos` |
| 2. `registrar_prestamo` | Ejemplar que ya está prestado | `El ejemplar N no esta disponible para prestamo` |
| 2. `registrar_prestamo` | Una cuenta con rol `lector` intenta registrar | `El usuario N no tiene permisos para registrar prestamos` |
| 3. Trigger | `INSERT` directo sobre un ejemplar con préstamo abierto | `El ejemplar N ya tiene un prestamo abierto` |
| 3. Trigger | `INSERT` directo con `fecha_limite` anterior a `fecha_prestamo` | `La fecha limite (…) no puede ser anterior a la fecha de prestamo (…)` |
| 4. `registrar_devolucion` | Devolver dos veces el mismo préstamo | `El prestamo N ya tiene una devolucion registrada` |
| 4. `registrar_prestamo` | Prestar un ejemplar que quedó `dañado` | `El ejemplar N no esta disponible para prestamo` |
| 4. Trigger | `INSERT` directo sobre ese ejemplar `dañado` | `El ejemplar N no esta en buen estado fisico (estado: dañado)` |

**Guardar la salida (`09`).** Con `docker compose exec -T` el resultado y los errores llegan por separado y, al guardarlos con `>`, los errores pueden quedar debajo del encabezado de otra sección. Para que cada error salga en su lugar, se juntan los dos flujos dentro del contenedor y se copia el archivo:

```powershell
docker compose exec -T postgres sh -c "psql -U curso -d curso -P pager=off -f /scripts/pruebas-programacion.sql > /tmp/09.txt 2>&1"
docker compose cp postgres:/tmp/09.txt docs\salidas\09-pruebas-programacion-hito4.txt
```

Los números de `id_prestamo` y de ejemplar que aparecen en los mensajes cambian de una corrida a otra (son identidades de la base); lo que debe coincidir es qué casos pasan y cuáles fallan.

### 7. Hito 5: vistas, roles y cuentas de prueba (S25)

`postgres/init/04_vistas-api.sql`, `05_roles.sql` y `06_cuentas-prueba.sql` son copias idénticas de `vistas-funciones-api.sql`, `roles.sql` y `cuentas-prueba.sql` (en `postgres/scripts/`). En una base nueva (sección 1) corren solas, en ese orden, después de `03_programacion.sql`. En una base que ya existe se aplican a mano:

```bash
docker compose exec postgres psql -U curso -d curso -v ON_ERROR_STOP=1 -f /scripts/vistas-funciones-api.sql
docker compose exec postgres psql -U curso -d curso -v ON_ERROR_STOP=1 -f /scripts/roles.sql
docker compose exec postgres psql -U curso -d curso -v ON_ERROR_STOP=1 -f /scripts/cuentas-prueba.sql
```

**Reglas de repetición.**

- `roles.sql` y `cuentas-prueba.sql` se pueden repetir (el primero borra y recrea los roles; el segundo no toca las cuentas que ya existen).
- Si se vuelve a correr `01_esquema.sql` (borra el esquema) o `03_programacion.sql` (devuelve los procedimientos a `SECURITY INVOKER`), hay que repetir `vistas-funciones-api.sql` y después `roles.sql`.
- Los roles son del **servidor**, no de una base. Si existe una base `copia` con permisos para ellos, `roles.sql` falla en `DROP ROLE` hasta que esa base se borre (`DROP DATABASE copia`).

**Comprobar los roles y las cuentas.** Deben salir 5 roles con `rolsuper = f` y las 3 cuentas del personal:

```bash
docker compose exec postgres psql -U curso -d curso \
  -c "SELECT rolname, rolsuper FROM pg_roles WHERE rolname LIKE 'biblio_%' ORDER BY rolname;" \
  -c "SELECT c.usuario, r.nombre AS perfil FROM biblioteca.cuenta c JOIN biblioteca.rol r USING (id_rol) WHERE c.usuario IN ('jorge','marta','lucia') ORDER BY c.usuario;"
```

**Correr las pruebas de permisos.** `pruebas-permisos.sql` crea sus propios datos (cuentas y libros con prefijo `zz`), prueba cada rol con `SET ROLE` y termina en `ROLLBACK`, así que no deja nada en la base y se puede repetir. Cada línea dice `OK` o `FALLO`; si hay algún `FALLO`, `psql` termina con un código distinto de 0. La última línea debe ser `RESUMEN: 93 pruebas, 0 fallos`.

```bash
docker compose exec postgres psql -U curso -d curso -P pager=off -f /scripts/pruebas-permisos.sql
```

**Ojo con el orden:** correrla **antes** de cargar `datos-prueba.sql`. La batería usa el documento `9000000001` para su cuenta `zz_admin` y `datos-prueba.sql` lo usa para `bib_prueba`; si ya se cargaron los datos de prueba, el script se detiene con `duplicate key value violates unique constraint "cuenta_documento_key"`. Si hace falta correrla con los datos cargados, se cambia el prefijo `90000000` por otro (por ejemplo `91000000`) en todo el script.

**Guardar la salida (`10`).** Igual que en la sección 6, se juntan los dos flujos dentro del contenedor y se copia el archivo:

```powershell
docker compose exec -T postgres sh -c "psql -U curso -d curso -P pager=off -f /scripts/pruebas-permisos.sql > /tmp/10.txt 2>&1"
docker compose cp postgres:/tmp/10.txt docs\salidas\10-pruebas-permisos-hito5.txt
```

### 8. Hito 5: la API REST (S26)

El servicio `node` del `docker-compose.yml` monta `node/proyecto/`, y ahí vive la API. Requiere la base con las secciones 1 y 7 hechas (los roles `biblio_*` y las cuentas de prueba). Para que `pruebas.http` complete sus casos de mora, además las cargas limpias y `datos-prueba.sql` (sección 3).

```bash
# Arrancar (o reiniciar) el contenedor: hace npm install y npm run dev
docker compose up -d node
docker compose restart node
docker compose logs -f node
```

En los logs debe aparecer, con los cinco roles conectados y ninguno superusuario:

```
Verificando las conexiones a PostgreSQL...
  autenticador  → rol biblio_autenticador
  lector        → rol biblio_lector
  bibliotecario → rol biblio_bibliotecario
  administrador → rol biblio_administrador
  auditor       → rol biblio_auditor
API en http://localhost:3000  ·  documentación en http://localhost:3000/docs
```

Si aparece `No se pudo conectar el perfil ...`, falta correr `roles.sql`. Con `npm run dev` el servidor se reinicia solo cada vez que se guarda un archivo de `src/`, y las sesiones (que están en memoria) se pierden. La documentación interactiva (Scalar) está en `http://localhost:3000/docs` y el JSON de OpenAPI en `http://localhost:3000/openapi.json`. El detalle de la API (endpoints, errores, variables de entorno, decisiones y límites) está en `node/proyecto/README.md`, y los endpoints también en la sección [API REST (Hito 5)](#api-rest-hito-5).

### 9. Cómo verificar que todo funciona

Se hace sobre la base recién creada, en este orden. Cada paso dice qué debe verse.

1. **Base nueva con el init completo** (sección 1: `docker compose down`, vaciar `postgres/data/`, `docker compose up -d postgres`). Comprobar con la consulta de la sección 7: 5 roles `biblio_*` con `rolsuper = f` y las cuentas `jorge`, `marta` y `lucia`.
2. **Pruebas de permisos** (sección 7), todavía sin datos de prueba: la última línea debe ser `RESUMEN: 93 pruebas, 0 fallos`.
3. **Cargas y datos de prueba** (secciones 2 y 3): `carga-libros.sql`, `carga-lectores.sql` y `datos-prueba.sql`. Los reportes de `reportes.sql` deben dar 22, 2, 3 y 4 filas.
4. **Levantar la API** (sección 8): en el log, los cinco perfiles conectados con roles `biblio_*` (ninguno `curso`) y la línea `API en http://localhost:3000`.
5. **Documentación:** abrir `http://localhost:3000/docs`. Deben verse los grupos Sesión, Libros, Lectores, Préstamos, Reportes y Cuentas. Hacer `POST /login` con `marta` / `biblioteca2026`, copiar el token, pegarlo como *Bearer* y probar `GET /libros` con "Test Request".
6. **Colección de pruebas:** abrir `node/proyecto/pruebas.http` en VS Code (extensión REST Client) y ejecutar las peticiones **en orden, de arriba abajo**. Cada petición anota el estado que debe devolver (`→ 201`); ninguna debe responder 500. Se puede repetir sin reiniciar la base porque usa datos al azar.
7. **Los reportes por la API deben coincidir con los de SQL:** con el token de `lucia`, `GET /reportes/top-libros` devuelve 22 filas, `lectores-que-mas-leen` 2, `morosos` 3 y `avisos-mora` 4.
8. **Seguridad en las dos capas:** con el token de un lector, `GET /lectores` responde 403; con `marta`, `GET /reportes/morosos` responde 403; sin token, cualquier ruta responde 401; y `GET /mis-prestamos` de un lector solo devuelve sus propios préstamos.
9. **La GUI no toca la base:** el único código que se conecta a PostgreSQL es `node/proyecto/src/db.js`; `public/` solo puede llamar a la API con `fetch`.
10. **Evidencia:** guardar la salida `10` (sección 7) y los pantallazos o el video de la colección `pruebas.http` ejecutada.

## Mapeo CSV → esquema propio

Todas las tablas están en el esquema `biblioteca`; la bitácora está en `carga.rechazo_carga`.

### Libros (`isbn, titulo, autor, categoria, anio_publicacion, ejemplares_disponibles`)

| Columna del CSV          | Destino                                   | Transformación                                                                                                                                                    | Regla de validación (motivo en bitácora)                                                                                                                                            |
| ------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isbn`                   | `libro.isbn`                              | `trim`; se quitan los guiones                                                                                                                                     | no vacío (`isbn vacío`); 13 dígitos (`isbn no tiene 13 dígitos`); no existe en `libro` (`isbn ya existe en el catálogo`); no repetido en el archivo (`isbn repetido en el archivo`) |
| `titulo`                 | `libro.titulo`                            | `trim`                                                                                                                                                            | no vacío (`título vacío`)                                                                                                                                                           |
| `autor`                  | `libro.autor`                             | `trim`                                                                                                                                                            | no vacío (`autor vacío`)                                                                                                                                                            |
| `categoria`              | `categoria.nombre` → `libro.id_categoria` | alta con `ON CONFLICT (nombre) DO NOTHING` y búsqueda de la clave por nombre                                                                                      | no vacía (`categoría vacía`)                                                                                                                                                        |
| `anio_publicacion`       | `libro.anio_publicacion`                  | `::integer`                                                                                                                                                       | solo dígitos (`año no numérico`); entre 1450 y 2100 (`año fuera de rango`)                                                                                                          |
| `ejemplares_disponibles` | `ejemplar` (una fila por copia)           | `generate_series(1, n)`; `codigo = isbn-n`; `estado = 'bueno'` (condición física; si la copia está prestada se calcula en la vista `ejemplar_con_disponibilidad`) | entero de hasta 4 dígitos (`ejemplares no numérico`); mayor o igual a 0 (`ejemplares negativo`)                                                                                     |
| _(estructura)_           | todo el archivo                           | n/a                                                                                                                                                               | exactamente 6 columnas (`tiene N columnas, se esperaban 6`)                                                                                                                         |

### Lectores (`documento, nombres, apellidos, correo, telefono`): todos van a `cuenta`

| Columna del CSV        | Destino                               | Transformación                                      | Regla de validación (motivo en bitácora)                                                                                                                                |
| ---------------------- | ------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `documento`            | `cuenta.documento` y `cuenta.usuario` | `trim`                                              | no vacío (`documento vacío`); 6 a 15 dígitos (`documento no numérico o de longitud inválida`); no existe en `cuenta` (`documento ya existe`); no repetido en el archivo |
| `nombres`              | `cuenta.nombres`                      | `trim`                                              | no vacío (`nombres vacíos`)                                                                                                                                             |
| `apellidos`            | `cuenta.apellidos`                    | `trim`                                              | no vacío (`apellidos vacíos`)                                                                                                                                           |
| `correo`               | `cuenta.correo`                       | `lower(trim(...))`                                  | no vacío (`correo vacío`); formato válido (`correo inválido`); no registrado (`correo ya registrado`); no repetido en el archivo                                        |
| `telefono`             | `cuenta.telefono`                     | `trim`                                              | 7 a 10 dígitos (`teléfono inválido`); coincide con el `CHECK` del esquema                                                                                               |
| _(no viene en el CSV)_ | `cuenta.id_rol`                       | id del rol `lector` (creado en `02_roles.sql`)      | si el rol no existe, la carga se detiene con un mensaje claro                                                                                                           |
| _(no viene en el CSV)_ | `cuenta.contrasena`                   | `crypt(documento, gen_salt('bf'))` (bcrypt con sal) | nunca en texto plano                                                                                                                                                    |
| _(estructura)_         | todo el archivo                       | n/a                                                 | exactamente 5 columnas                                                                                                                                                  |

## Criterios por tipo de error

Principio: **normalizar sí, adivinar no.** Se corrige lo que se puede arreglar de forma mecánica; lo demás se rechaza y queda en la bitácora con archivo, línea, contenido y motivo.

### Los 14 errores de los archivos del curso

| #   | Archivo, línea | Error                                | Decisión | Justificación                                                                 |
| --- | -------------- | ------------------------------------ | -------- | ----------------------------------------------------------------------------- |
| 1   | libros, 2      | ISBN `…001` ya existe en el catálogo | Rechazar | El título dice "edición duplicada": no se sabe si es otra edición o un error. |
| 2   | libros, 3      | título vacío                         | Rechazar | Dato obligatorio que no se puede inventar.                                    |
| 3   | libros, 4      | año = `dos`                          | Rechazar | No hay conversión mecánica de una palabra a un año.                           |
| 4   | libros, 5      | año = `MCMXLIX`                      | Rechazar | Convertir números romanos no es una corrección segura.                        |
| 5   | libros, 6      | 7 columnas en vez de 6               | Rechazar | No se sabe cuál columna sobra.                                                |
| 6   | libros, 7      | autor vacío                          | Rechazar | Obligatorio.                                                                  |
| 7   | libros, 8      | ISBN vacío                           | Rechazar | Es la clave de negocio del libro.                                             |
| 8   | libros, 9      | ejemplares = `-3`                    | Rechazar | No existen copias negativas.                                                  |
| 9   | lectores, 2    | documento `…001` ya existe           | Rechazar | Identificador único (`UNIQUE` en `cuenta`).                                   |
| 10  | lectores, 3    | correo vacío                         | Rechazar | La notificación de mora necesita el correo; el esquema lo exige.              |
| 11  | lectores, 4    | correo sin `@`                       | Rechazar | No se puede adivinar el correo correcto.                                      |
| 12  | lectores, 5    | teléfono `tres-cero-cero`            | Rechazar | Dato inválido; el esquema también lo exige (`CHECK`).                         |
| 13  | lectores, 6    | documento vacío                      | Rechazar | Identificador obligatorio.                                                    |
| 14  | lectores, 7    | nombres vacíos                       | Rechazar | Obligatorio.                                                                  |

### Correcciones automáticas y reglas adicionales

| Caso                                           | Acción                                  | Justificación                                                                                                                                                                                    |
| ---------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Espacios al inicio o al final                  | Corregir (`trim`)                       | No descartar datos válidos por formato.                                                                                                                                                          |
| Correo con mayúsculas                          | Corregir (`lower`)                      | Normalizar para comparar duplicados y buscar.                                                                                                                                                    |
| ISBN con guiones (`978-0000000103`)            | Corregir (quitar guiones)               | Es el mismo ISBN escrito de otra forma.                                                                                                                                                          |
| Categoría que no existe todavía                | Crearla y usar su clave                 | La categoría es un dato válido del catálogo.                                                                                                                                                     |
| ISBN repetido dentro del mismo archivo         | Conservar el primero, rechazar el resto | La copia va a la bitácora.                                                                                                                                                                       |
| Documento o correo repetido dentro del archivo | Conservar el primero, rechazar el resto | Un documento identifica a una sola persona.                                                                                                                                                      |
| Correo ya usado por otra cuenta                | Rechazar (`correo ya registrado`)       | Cada lector debe tener su correo para las notificaciones. La carga lo rechaza con un motivo legible y además lo respalda el índice único `cuenta_correo_uq` (sobre `lower(correo)`) del esquema. |

## Preguntas del laboratorio y resultados

### 1. ¿Por qué un `COPY` directo a la tabla final no sirve para un archivo con errores?

Se probó cargando `libros_semilla_con_errores.csv` directamente en una tabla con las mismas restricciones que la tabla final:

```
ERROR:  null value in column "titulo" of relation "libro_directo" violates not-null constraint
DETAIL:  Failing row contains (9780000000033, null, Julio Cortázar, Novela, 1963, 3).
CONTEXT:  COPY libro_directo, line 3: "9780000000033,,Julio Cortázar,Novela,1963,3"
```

1. **Es todo o nada.** `COPY` es una sola sentencia: al fallar la línea 3 también se deshace la línea 2, que estaba bien.
2. **Solo se ve el primer error.** El archivo trae 8 filas malas por motivos distintos y habría que corregir y repetir 8 veces.
3. **El mensaje es del motor, no del negocio.** Además, varios errores ni llegan a la restricción: un texto en una columna `integer` falla al convertir el tipo, y una fila con una columna de más falla al partir la línea.

### 2. ¿Qué pasa si se vuelve a correr la carga limpia?

- **Libros:** las 32 filas salen rechazadas con el motivo `isbn ya existe en el catálogo`.
- **Lectores:** las 20 filas salen rechazadas con el motivo `documento ya existe`.

No se duplica nada: con solo la semilla quedan 32 libros, 94 ejemplares, 9 categorías y 20 cuentas. La carga se puede repetir sin riesgo, y cada intento queda en la bitácora.

### 3. Prueba de la última línea de defensa

**Qué se hizo.** Se copió `carga-libros.sql` a `prueba-sin-regla-titulo.sql` y se comentó la regla `WHEN titulo = '' THEN 'título vacío'` del `CASE` (el original no se tocó). Se cargó `datos/prueba_titulo_vacio.csv`, que trae 2 filas válidas, 1 con título vacío y 1 sin autor.

**Qué pasó en la base de datos.**

1. Sin la regla, la fila de título vacío pasó la validación y llegó al `INSERT` en `libro`.
2. La frenó el `CHECK` del esquema (`libro_check`, que exige título y autor no vacíos):

```
ERROR:  new row for relation "libro" violates check constraint "libro_check"
DETAIL:  Failing row contains (40, 7, 9780000000203, , Autor Tres, null, 2003, t).
```

3. El error abortó la transacción (`BEGIN ... COMMIT`) y PostgreSQL la revirtió completa.

**Resultado en los datos.**

- Ninguna fila del archivo entró a `libro`, ni siquiera las dos válidas.
- La bitácora quedó sin registros de esa carga: la fila del autor vacío, que sí tenía su regla activa, tampoco quedó registrada, porque el error ocurrió antes del paso que escribe en `carga.rechazo_carga`.
- Con la regla activa (script normal, mismo archivo) el resultado fue 2 cargadas y 2 rechazadas, con los motivos `título vacío` y `autor vacío`.

**Conclusión.** Los `CHECK` evitan que entre un dato inválido, pero no sirven como sistema de carga masiva: un solo error cancela toda la carga y se pierde la información de diagnóstico. Por eso hay que validar antes, en la tabla de paso, con motivos legibles.

## CSV propio

`postgres/scripts/datos/libros_propio.csv`: 5 libros válidos que no están en la semilla (uno con el ISBN escrito con guion, que se corrige, y una categoría nueva, `Autoayuda`) y 3 errores que no aparecen en los archivos del curso.

| Línea | Error                              | Motivo registrado           |
| ----- | ---------------------------------- | --------------------------- |
| 7     | Mismo ISBN dos veces en el archivo | isbn repetido en el archivo |
| 8     | Año 2101                           | año fuera de rango          |
| 9     | ISBN de 12 dígitos                 | isbn no tiene 13 dígitos    |

Resultado: 5 cargadas y 3 rechazadas.

## S16: los cuatro reportes

Los reportes están en `postgres/scripts/reportes.sql`; cada consulta lleva encima un comentario con qué devuelve, las decisiones tomadas y el resultado esperado con los datos de prueba.

### Reglas del grupo

- Un préstamo está **abierto** si no tiene fila en `devolucion` (desde el Hito 3 `prestamo.estado` ya no existe: el estado se calcula en la vista `prestamo_con_estado`).
- **Mora:** préstamo abierto con `fecha_limite < CURRENT_DATE`. El préstamo que vence hoy **no** está en mora.
- Un préstamo devuelto después de su `fecha_limite` ya no es mora: ya se devolvió.
- **"Libros leídos"** son los préstamos devueltos.
- Plazo de préstamo: 14 días (`fecha_limite = fecha_prestamo + 14`), con renovaciones permitidas por regla del grupo (una renovación mueve `fecha_limite`).
- Un ejemplar está **disponible** si su condición física es `bueno` y no tiene un préstamo abierto (vista `ejemplar_con_disponibilidad`).

### Decisiones por reporte

| Reporte                                | La unidad es…      | Qué devuelve y decisiones                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Los 20 libros más prestados         | el libro           | Título y número de préstamos de todas las copias juntas. Empates en el puesto 20: `FETCH FIRST 20 ROWS WITH TIES` incluye a todos los empatados. Los libros sin préstamos salen con 0 solo si el top 20 no se completa con libros prestados. |
| 2. El o los lectores que más han leído | el lector          | Solo cuentan los préstamos con devolución. Empates: `= max(...)` devuelve a todos los empatados (`LIMIT 1` dejaría uno por fuera).                                                                                                           |
| 3. Lectores morosos                    | el lector, una vez | `EXISTS` evita repetir al lector que tiene varios préstamos en mora.                                                                                                                                                                         |
| 4. Préstamos en mora                   | el préstamo        | Nombre, correo y teléfono del lector, libro, fecha límite y días de mora, de mayor a menor mora. Es la lista del botón "Enviar notificación".                                                                                                |

### Cómo cambia respecto al demo del profesor

- **El préstamo apunta a un ejemplar**, no al libro: cada reporte lleva un join más (`prestamo → ejemplar → libro`) y el reporte 1 agrupa por libro, no por copia.
- **Los datos del lector** (nombre, correo, teléfono) están en `cuenta`, no en una tabla `lector`.
- **La fecha esperada de devolución** es `prestamo.fecha_limite`.
- **Un préstamo abierto** es el que no tiene fila en `devolucion`; se resuelve con `NOT EXISTS`.

## Datos de prueba

`postgres/scripts/datos-prueba.sql` inserta 29 préstamos (21 devueltos y 8 abiertos) sobre la semilla de 32 libros y 20 lectores. Un préstamo devuelto tiene su fila en `devolucion` y uno abierto no la tiene; si una copia está prestada se calcula en la vista `ejemplar_con_disponibilidad`, no se guarda. Las fechas son relativas a `CURRENT_DATE`, así que la mora da lo mismo el día de la sustentación. El resultado esperado de cada caso está escrito en el encabezado del script, antes de las consultas.

| #   | Caso                                             | Reporte | Qué debe pasar                                                   |
| --- | ------------------------------------------------ | ------- | ---------------------------------------------------------------- |
| 1   | Libro que nadie ha prestado                      | 1       | No aparece: ya hay 22 libros con préstamos                       |
| 2   | Empate en el último puesto del top               | 1       | Salen los 18 libros empatados con 1 préstamo (22 filas en total) |
| 3   | Dos lectores empatados en el primer lugar        | 2       | Salen Mariana y Santiago, con 4 devueltos cada uno               |
| 4   | Lector con préstamos abiertos y ninguno devuelto | 2       | Juan David no sale, aunque tiene 5 préstamos                     |
| 5   | Préstamo devuelto después de la fecha límite     | 3 y 4   | No cuenta como mora                                              |
| 6   | Préstamo abierto que vence hoy                   | 3 y 4   | No está en mora (regla `<`)                                      |
| 7   | Lector con dos préstamos en mora                 | 3 y 4   | Una vez en el reporte 3 y dos veces en el 4                      |
| 8   | Lector sin ningún préstamo                       | Todos   | No aparece en ningún reporte                                     |

Resultado con los datos de prueba: el reporte 1 devuelve 22 filas, el 2 devuelve 2, el 3 devuelve 3 y el 4 devuelve 4. Los 8 casos coincidieron con lo esperado en la primera corrida. La tabla de verificación completa, con la salida de `psql`, está en [`entregas/S16/verificacion-parte-b.md`](entregas/S16/verificacion-parte-b.md).

## Checkpoint del Hito 2

| Pieza                                                                    | Dónde quedó                                                          | Sesión |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------ |
| Esquema que corre limpio desde `postgres/init/` con la base vacía        | `postgres/init/01_esquema.sql`                                       | S14    |
| Carga de libros y lectores desde CSV, con el semilla y con un CSV propio | `postgres/scripts/carga-*.sql` y `postgres/scripts/datos/`           | S14    |
| Validación de filas mal formadas y duplicados, con bitácora              | Los mismos scripts de carga y las tablas de criterios de este README | S14    |
| Las consultas de los 4 reportes, documentadas                            | `postgres/scripts/reportes.sql` (y `datos-prueba.sql`)               | S16    |

## Checkpoint del Hito 3

| Pieza                                                                | Dónde quedó                                                                                                                                                                                          | Sesión   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Análisis de formas normales con dependencias funcionales             | [`entregas/S20/hito3-normalizacion.md`](entregas/S20/hito3-normalizacion.md), secciones 2 y 3; análisis completo en [`entregas/S19/parte-b-normalizacion.md`](entregas/S19/parte-b-normalizacion.md) | S18, S19 |
| Corrección de anomalías o desnormalización justificada               | El mismo documento, secciones 4 y 5 (con la medición de `EXPLAIN ANALYZE`); `postgres/scripts/normalizacion.sql`; salida en `docs/salidas/07-migracion-hito3.txt`                                    | S19, S20 |
| Esquema actualizado y coherente con el análisis                      | `postgres/init/01_esquema.sql`, probado en una base vacía (sección 5 de la guía); documento, sección 6                                                                                               | S20      |
| Reportes de S16 corridos sobre el esquema nuevo (22, 2, 3 y 4 filas) | `postgres/scripts/reportes.sql`; salidas `06-reportes-parte-b.txt` (base nueva) y `08-reportes-hito3.txt` (base migrada)                                                                             | S16, S20 |

## Checkpoint del Hito 4

| Pieza | Dónde quedó | Sesión |
|---|---|---|
| Procedimiento almacenado funcional | `postgres/scripts/programacion.sql` (`registrar_prestamo` y `registrar_devolucion`); casos en `postgres/scripts/pruebas-programacion.sql` | S22 |
| Trigger con propósito real de negocio | `prestamo_validar_trg` (`BEFORE INSERT ON prestamo`), en `programacion.sql`; regla y justificación en [Lógica en la base de datos](#lógica-en-la-base-de-datos) y en Decisiones de diseño | S22 |
| El init crea la base con la lógica incluida | `postgres/init/03_programacion.sql`, probado en una base vacía (sección 6 de la guía) | S22 |
| Evidencia de funcionamiento | Salida `docs/salidas/09-pruebas-programacion-hito4.txt`; video o pantallazos: https://youtu.be/vxqt8317l5E | S22 |

## Checkpoint del Hito 5

| Pieza | Dónde quedó | Sesión |
|---|---|---|
| Un rol de PostgreSQL por perfil con privilegios mínimos | `postgres/scripts/roles.sql` (copia en `init/05_roles.sql`); matriz en [Roles, vistas y permisos](#roles-vistas-y-permisos-hito-5); 93 pruebas en `pruebas-permisos.sql`, salida `docs/salidas/10-pruebas-permisos-hito5.txt` | S25 |
| Vistas, funciones y procedimientos que la API puede llamar | `postgres/scripts/vistas-funciones-api.sql` (copia en `init/04_vistas-api.sql`) | S25 |
| Login con contraseñas hasheadas (bcrypt con sal) | `cuentas-prueba.sql` y `cuenta_para_login` en la base; `node/proyecto/src/auth.js` con `bcryptjs` | S25, S26 |
| La API cubre libros, lectores, préstamos, devoluciones, reportes y cuentas | `node/proyecto/src/rutas/`; tabla de endpoints en [API REST (Hito 5)](#api-rest-hito-5) | S26 |
| Documentación OpenAPI completa y accesible | `http://localhost:3000/docs` (Scalar) y `/openapi.json`; comentarios `@openapi` en cada ruta | S26 |
| La GUI no accede directo a PostgreSQL | Solo `node/proyecto/src/db.js` se conecta a la base; `public/` se sirve desde el mismo servidor que la API | S26 |
| Colección de pruebas por perfil | `node/proyecto/pruebas.http` (casos que pasan y casos 401, 403, 404, 409 y 422); guía de verificación en la sección 9 | S26 |

## Decisiones de diseño

- **Bitácora fuera del modelo.** `carga.rechazo_carga` vive en un esquema aparte (`carga`) para no alterar el modelo de la biblioteca. Las tablas de paso son temporales y se borran al terminar cada carga.
- **Correo y teléfono obligatorios** en `cuenta`, con `CHECK` de formato, porque la notificación de mora debe mostrar nombre, correo y teléfono del lector.
- **Ejemplares.** El CSV trae una cantidad; el esquema guarda una fila por copia, con `codigo = isbn-número de copia` y `estado = 'bueno'` (condición física de la copia). El `codigo` lleva el ISBN como etiqueta de la copia física; se acepta como identificador, no como dato derivado.
- **Lectores.** Se cargan en `cuenta` con el rol `lector`. El `usuario` es el documento y la contraseña inicial es el documento con hash bcrypt, nunca en texto plano.
- **Devolución.** `devolucion` usa `id_prestamo` como llave primaria y a la vez foránea hacia `prestamo`: hay como máximo una devolución por préstamo y no tiene id propio.
- **Notificación sin tabla.** La notificación es una funcionalidad del sistema y no necesita tabla; el reporte de préstamos en mora es una consulta.
- **Esquemas en los scripts de carga.** Trabajan con `search_path` en `carga, public` (`public` para que `crypt` y `gen_salt` de `pgcrypto` sigan disponibles) y escriben `biblioteca.` delante de cada tabla del modelo; solo la bitácora vive en `carga`.
- **Datos de prueba repetibles.** Los préstamos de prueba los registra una cuenta de bibliotecario `bib_prueba`; al volver a correr `datos-prueba.sql`, primero se borra todo lo que esa cuenta registró y se vuelve a crear.
- **Lo derivado se calcula, no se guarda (Hito 3).** `prestamo.estado` se eliminó y `ejemplar.estado` quedó solo con la condición física (`bueno`, `dañado`, `perdido`). Si un préstamo está abierto o si una copia está disponible lo dicen las vistas `prestamo_con_estado`, `ejemplar_con_disponibilidad` y `libro_disponibilidad`, así que no hay copia que se pueda desincronizar. Medido con `EXPLAIN ANALYZE`, el catálogo tarda menos de 1 ms con los datos del proyecto, por eso no se desnormalizó. La justificación está en [`entregas/S20/hito3-normalizacion.md`](entregas/S20/hito3-normalizacion.md).
- **Renovaciones.** Regla del grupo: se permiten, y una renovación mueve `fecha_limite`. Por eso `fecha_limite` se guarda y no se calcula como `fecha_prestamo + 14`.
- **`devolucion.estado_ejemplar` es un dato histórico.** Dice cómo estaba la copia al devolverla; usa el mismo vocabulario que `ejemplar.estado`, pero no se mantiene sincronizado con él.
- **Correo único.** `cuenta_correo_uq` es un índice único sobre `lower(correo)`: `Ana@x.co` y `ana@x.co` son el mismo correo, igual que en la carga.
- **Índices en las llaves foráneas** `ejemplar(id_libro)`, `prestamo(id_ejemplar)` y `prestamo(id_usuario_lector)`. PostgreSQL no los crea solo; el DBMS los mantiene, por eso no son redundancia del modelo.
- **Regla de préstamo único por ejemplar (Hito 4).** Respaldada en la base con el trigger `prestamo_validar_trg` (`BEFORE INSERT ON prestamo`), que impide prestar copias con préstamo abierto o fuera de estado `bueno`.
- **Un rol de PostgreSQL por perfil (Hito 5).** `biblio_lector`, `biblio_bibliotecario`, `biblio_administrador` y `biblio_auditor`, más `biblio_autenticador` que solo puede leer el hash para el login. Ninguno es superusuario ni dueño de nada; la API se niega a arrancar si alguno lo fuera y nunca se conecta como `curso`.
- **Escritura de cuentas y lectores solo por procedimientos.** `cuenta` mezcla lectores y personal, y un permiso por columna no distingue filas: con `UPDATE` sobre `cuenta`, un bibliotecario podría cambiar a un administrador. Por eso `crear_lector`, `editar_lector`, `inactivar_lector` y los tres procedimientos de cuentas de bibliotecario son `SECURITY DEFINER` y revisan el rol de la cuenta destino. El bibliotecario no tiene acceso a la tabla `cuenta`.
- **Reglas de mora escritas dentro de la vista `lectores`.** Una vista lee las tablas con los permisos de su dueño pero ejecuta las funciones con los permisos de quien la consulta, y el bibliotecario no tiene `EXECUTE` sobre `lector_en_mora`.
- **Contraseñas con bcrypt calculado por la API** (costo 10). La base rechaza cualquier contraseña que no tenga forma de hash bcrypt. Al iniciar sesión, un usuario inexistente se compara contra un hash falso para que no se pueda saber por el tiempo de respuesta qué usuarios existen.
- **Quien registra es la sesión.** Los procedimientos reciben `p_id_registra` y solo validan que sea personal activo, no que sea quien llama; la API pasa siempre el `id_usuario` de la sesión y nunca uno del cuerpo de la petición. Lo mismo con `mis_prestamos`.
- **Seguridad en dos capas.** La API decide qué perfil usa cada ruta (401 y 403) y la base decide qué puede hacer cada rol (`permission denied`). Si una ruta se programa mal, la base responde 403 en vez de obedecer.
- **Un préstamo bloquea la copia.** La API hace `SELECT ... FOR UPDATE` sobre el ejemplar antes de llamar a `registrar_prestamo`. Sin eso, dos préstamos simultáneos de la misma copia pasaban los dos la validación (cada uno no ve todavía el `INSERT` del otro) y se creaban los dos.
- **Bajas como inactivación.** Libros, lectores y cuentas de bibliotecario no se borran: se marcan inactivos y se conserva el historial. Al desactivar un lector o una cuenta, la API cierra sus sesiones abiertas.
- **Sesión simple.** Token aleatorio guardado en memoria; se pierde al reiniciar el servidor. El proyecto no pide JWT ni OAuth.

## Lógica en la base de datos

Objetos definidos en `postgres/scripts/programacion.sql` (y replicados en `postgres/init/03_programacion.sql` para el arranque limpio):

| Objeto                                        | Tipo                       | Tabla / evento               | Regla que implementa                                                                                                                                                              |
| --------------------------------------------- | -------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ejemplar_disponible(p_id_ejemplar)`          | Función (`SQL`, `STABLE`)  | —                            | Verifica que el ejemplar exista, esté en estado `bueno`, su libro esté activo y no tenga un préstamo sin devolución.                                                              |
| `lector_en_mora(p_id_lector)`                 | Función (`SQL`, `STABLE`)  | —                            | Verifica si el lector tiene al menos un préstamo abierto con `fecha_limite < CURRENT_DATE`.                                                                                       |
| `validar_prestamo()` / `prestamo_validar_trg` | Trigger (`PL/pgSQL`)       | `prestamo` (`BEFORE INSERT`) | Impide que un ejemplar tenga dos préstamos abiertos simultáneos o se preste si su libro está inactivo o su estado físico no es `bueno`, y rechaza una `fecha_limite` anterior a la `fecha_prestamo`, incluso en `INSERT` directos.             |
| `registrar_prestamo(...)`                     | Procedimiento (`PL/pgSQL`) | —                            | Valida cuenta activa del lector, ausencia de mora, permisos de `bibliotecario`/`administrador` y disponibilidad del ejemplar antes de insertar el préstamo (14 días por defecto). |
| `registrar_devolucion(...)`                   | Procedimiento (`PL/pgSQL`) | —                            | Valida permisos del personal y que el préstamo siga abierto, registra la fila en `devolucion` y actualiza `ejemplar.estado` si la copia regresa `dañado` o `perdido`.             |

Desde el Hito 5, `vistas-funciones-api.sql` cambia `registrar_prestamo` y `registrar_devolucion` a `SECURITY DEFINER` para que el rol del bibliotecario pueda llamarlos sin tener acceso a las tablas `prestamo` y `devolucion`. Por eso, si se vuelve a correr `programacion.sql`, hay que repetir `vistas-funciones-api.sql` y `roles.sql` (sección 7 de la guía).

## Roles, vistas y permisos (Hito 5)

Objetos definidos en `postgres/scripts/vistas-funciones-api.sql` y `roles.sql` (replicados en `postgres/init/04_vistas-api.sql` y `05_roles.sql`). Los roles de PostgreSQL son por **perfil**, no por persona: todos los lectores comparten `biblio_lector`.

### Roles de PostgreSQL (contraseñas de desarrollo)

Todos son `LOGIN`, `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION` y no son dueños de ninguna tabla ni rutina (el dueño es `curso`).

| Rol | Contraseña | Para qué |
|---|---|---|
| `biblio_lector` | `lector2026` | Perfil lector |
| `biblio_bibliotecario` | `bibliotecario2026` | Perfil bibliotecario |
| `biblio_administrador` | `administrador2026` | Perfil administrador |
| `biblio_auditor` | `auditor2026` | Perfil auditor |
| `biblio_autenticador` | `autenticador2026` | Solo el login: puede ejecutar `cuenta_para_login` |

La API lee estas contraseñas de variables de entorno (`DB_USUARIO_<PERFIL>`, `DB_CLAVE_<PERFIL>`) con estos valores por defecto.

### Matriz de permisos

`S` = SELECT, `I` = INSERT, `U` = UPDATE, `E` = EXECUTE, `—` = nada. A `PUBLIC` se le quita `EXECUTE` sobre todas las rutinas del esquema, y los cinco roles tienen `USAGE` en el esquema `biblioteca`.

| Objeto | lector | bibliotecario | administrador | auditor | autenticador |
|---|---|---|---|---|---|
| Tablas `rol`, `cuenta`, `prestamo`, `devolucion` | — | — | — | — | — |
| `categoria` | — | S, I | — | — | — |
| `libro` | — | S, I, U (sin DELETE) | — | — | — |
| `ejemplar` | — | S, I, U(estado) | — | — | — |
| `libro_disponibilidad`, `ejemplar_con_disponibilidad` | — | S | — | — | — |
| `catalogo` | S | S | — | — | — |
| `lectores`, `prestamo_detalle` | — | S | — | — | — |
| `cuenta_bibliotecario` | — | — | S | — | — |
| `top_libros`, `lectores_que_mas_leen`, `morosos`, `avisos_mora` | — | — | — | S | — |
| `cuenta_para_login(varchar)` | — | — | — | — | E |
| `mis_prestamos(integer)` | E | — | — | — | — |
| `registrar_prestamo`, `registrar_devolucion` | — | E | — | — | — |
| `crear_lector`, `editar_lector`, `inactivar_lector` | — | E | — | — | — |
| `crear_cuenta_bibliotecario`, `editar_cuenta_bibliotecario`, `cambiar_estado_cuenta_bibliotecario` | — | — | E | — | — |
| Funciones internas (`ejemplar_disponible`, `lector_en_mora`, `validar_prestamo`, `exigir_rol_activo`, `validar_datos_cuenta`, `exigir_hash_bcrypt`) | — | — | — | — | — |

### Vistas

| Vista | Qué devuelve | La lee |
|---|---|---|
| `catalogo` | Libros activos con categoría, número de ejemplares y disponibles | lector, bibliotecario |
| `lectores` | Lectores con su estado (`activa`) y si están en mora (`en_mora`) | bibliotecario |
| `prestamo_detalle` | Cada préstamo con lector, libro, ejemplar, estado (`en_uso` o `devuelto`) y `en_mora` | bibliotecario |
| `cuenta_bibliotecario` | Solo las cuentas de bibliotecario, sin contraseña | administrador |
| `top_libros`, `lectores_que_mas_leen`, `morosos`, `avisos_mora` | Los cuatro reportes del Hito 2 convertidos en vistas | auditor |

### Funciones y procedimientos

| Rutina | Rol que la ejecuta | Qué hace |
|---|---|---|
| `cuenta_para_login(usuario)` | autenticador | Devuelve el hash y el perfil de una cuenta **activa**; usuario inexistente y cuenta desactivada dan 0 filas |
| `mis_prestamos(id_usuario)` | lector | Historial de préstamos de ese usuario, con su mora |
| `registrar_prestamo`, `registrar_devolucion` | bibliotecario | Los del Hito 4, ahora `SECURITY DEFINER` |
| `crear_lector`, `editar_lector`, `inactivar_lector` | bibliotecario | Alta, edición y baja de cuentas con rol lector; `P0002` si el documento no es de un lector |
| `crear_cuenta_bibliotecario`, `editar_cuenta_bibliotecario`, `cambiar_estado_cuenta_bibliotecario` | administrador | Alta, edición y activación de cuentas de bibliotecario; rechazan contraseñas que no sean un hash bcrypt |

El bibliotecario también escribe directo (sin procedimiento) en `libro` (la baja es `UPDATE libro SET activo = false`; no tiene `DELETE`), `categoria` y `ejemplar` (`INSERT` y solo la columna `estado`).

### Cuentas de prueba

| Usuario | Perfil | Contraseña |
|---|---|---|
| `jorge` | administrador | `biblioteca2026` |
| `marta` | bibliotecario | `biblioteca2026` |
| `lucia` | auditor | `biblioteca2026` |
| el documento del lector (por ejemplo `1000000001`) | lector | su documento (contraseña inicial de la carga CSV) |

Los lectores existen solo si se corrió `carga-lectores.sql`. Todas las contraseñas se guardan con hash bcrypt con sal, nunca en texto plano.

## API REST (Hito 5)

API en Node.js (Express 5) en `node/proyecto/`, sobre el esquema `biblioteca`. Cada petición se ejecuta en PostgreSQL **con el rol del perfil de quien inició sesión**; las reglas de negocio las valida la base y la API traduce sus errores a códigos HTTP. Cómo levantarla y verificarla: secciones 8 y 9 de la guía. Documentación interactiva en `http://localhost:3000/docs`.

### Endpoints

Sin token responden **401**; con un perfil que no corresponde, **403**.

| Método y ruta | Perfil | Qué hace en la base | Respuestas |
|---|---|---|---|
| `POST /login` | — | `cuenta_para_login` + `bcrypt.compare`; devuelve un token | 200, 400, 401 |
| `POST /logout` | cualquiera | Cierra la sesión | 204 |
| `GET /libros?q=` | lector, bibliotecario | `SELECT` en `catalogo` (título, autor o categoría) | 200 |
| `GET /libros/{isbn}` | lector, bibliotecario | Un libro activo de `catalogo` | 200, 404 |
| `POST /libros` | bibliotecario | Categoría (si no existe) + `INSERT` en `libro` + copias en `ejemplar`, en una transacción | 201, 400, 409 |
| `PUT /libros/{isbn}` | bibliotecario | `UPDATE libro` | 200, 400, 404 |
| `DELETE /libros/{isbn}` | bibliotecario | `UPDATE libro SET activo = false` | 204, 404 |
| `GET /libros/{isbn}/ejemplares` | bibliotecario | Copias con su disponibilidad (`ejemplar_con_disponibilidad`) | 200, 404 |
| `POST /libros/{isbn}/ejemplares` | bibliotecario | `INSERT` de copias nuevas | 201, 400, 404 |
| `PATCH /ejemplares/{id}` | bibliotecario | `UPDATE ejemplar SET estado` | 200, 400, 404 |
| `GET /lectores?q=` | bibliotecario | `SELECT` en `lectores` | 200 |
| `GET /lectores/{documento}` | bibliotecario | Un lector | 200, 404 |
| `POST /lectores` | bibliotecario | `CALL crear_lector` (la API calcula el hash de la clave inicial, que es el documento) | 201, 400, 409, 422 |
| `PUT /lectores/{documento}` | bibliotecario | `CALL editar_lector` | 200, 400, 404, 409, 422 |
| `DELETE /lectores/{documento}` | bibliotecario | `CALL inactivar_lector` y cierre de sus sesiones | 204, 404 |
| `GET /prestamos?abiertos=&documento=` | bibliotecario | `SELECT` en `prestamo_detalle` | 200, 400 |
| `POST /prestamos` | bibliotecario | Busca lector y ejemplar, bloquea la copia y llama `registrar_prestamo` con el id de la sesión | 201, 400, 404, 422 |
| `POST /prestamos/{id}/devolucion` | bibliotecario | `CALL registrar_devolucion` con el id de la sesión | 200, 400, 404, 422 |
| `GET /mis-prestamos` | lector | `SELECT * FROM mis_prestamos($1)` con el `id_usuario` de la sesión | 200 |
| `GET /reportes` | auditor | Lista de reportes | 200 |
| `GET /reportes/{nombre}` | auditor | Lista cerrada: `top-libros`, `lectores-que-mas-leen`, `morosos`, `avisos-mora` → su vista | 200, 404 |
| `GET /cuentas`, `GET /cuentas/{id}` | administrador | `SELECT` en `cuenta_bibliotecario` | 200, 400, 404 |
| `POST /cuentas` | administrador | `bcrypt.hash` + `CALL crear_cuenta_bibliotecario` (clave de 8 caracteres o más) | 201, 400, 409, 422 |
| `PUT /cuentas/{id}` | administrador | `CALL editar_cuenta_bibliotecario` | 200, 400, 404, 409, 422 |
| `PATCH /cuentas/{id}` | administrador | `CALL cambiar_estado_cuenta_bibliotecario` (`{"activa": false}`) y cierre de sus sesiones | 200, 400, 404 |

La carga masiva por CSV no se expone como endpoint: sigue siendo el script SQL del Hito 2 (`carga-libros.sql` y `carga-lectores.sql`).

### Códigos de error

Todo error es JSON: `{ "error": "mensaje", "detalle": "..." }` (el `detalle` solo en errores de restricciones de la base).

| Código | Cuándo |
|---|---|
| 400 | Falta un campo, tiene un tipo equivocado, un id no es un número, o una restricción de la tabla lo rechaza (ISBN sin 13 dígitos, año fuera de rango, estado inválido) |
| 401 | Sin token, token inválido, credenciales incorrectas o cuenta desactivada |
| 403 | El perfil no puede hacer la operación |
| 404 | No existe el recurso (libro, lector, ejemplar, préstamo, cuenta o reporte) |
| 409 | Valor repetido (ISBN, documento, correo, usuario) |
| 422 | Una regla de negocio de la base lo impide (lector en mora, copia prestada o dañada, correo inválido...). El mensaje es el del procedimiento |
| 500 | Error inesperado del servidor; el detalle solo queda en el log |

### Límites conocidos

- **Los roles son por perfil, no por persona.** La base no puede impedir que `biblio_lector` llame `mis_prestamos(otro_id)`; lo garantiza la API, que toma el id siempre de la sesión.
- **`p_id_registra`:** la base valida que sea personal activo con el rol correcto, pero no que sea quien llama; la API pasa siempre el id de la sesión.
- **Los procedimientos `SECURITY DEFINER` corren con los permisos de `curso`**, por eso llevan `search_path` fijo (`biblioteca, pg_temp`) y `PUBLIC` no tiene `EXECUTE`.
- **No hay máximo de 3 préstamos simultáneos por lector:** la regla por defecto del documento del proyecto (sección 3.2) no está en `registrar_prestamo` ni en la API.
- **El bloqueo de la copia está en la API, no en la base.** Un `INSERT` directo desde otra herramienta podría duplicar un préstamo abierto. Para blindar también la base, `validar_prestamo` puede bloquear la fila de la copia al empezar: `PERFORM 1 FROM ejemplar WHERE id_ejemplar = NEW.id_ejemplar FOR UPDATE;`.
- **Las sesiones están en memoria:** se pierden al reiniciar el servidor, y no hay límite de intentos de login.
- **La contraseña inicial de los lectores es su documento:** válido para el curso, no para un servidor real.

## Archivos de salida

Los registros de consola de `psql` están en `docs/salidas/`:

| Archivo                              | Contenido                                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `01-libros-limpio.txt`               | Carga limpia inicial de libros                                                                  |
| `02-libros-con-errores.txt`          | Detección de los 8 errores en libros                                                            |
| `03-lectores-con-errores.txt`        | Detección de los 6 errores en lectores                                                          |
| `04-csv-propio.txt`                  | CSV propio: 5 cargadas y 3 rechazadas                                                           |
| `05-prueba-ultima-linea-defensa.txt` | Evidencia del `ROLLBACK` al comentar una regla del `CASE`                                       |
| `06-reportes-parte-b.txt`            | Los cuatro reportes con los datos de prueba, sobre una base creada con el init del Hito 3 (S16) |
| `07-migracion-hito3.txt`             | Evidencia, verificación y resultado de la migración `normalizacion.sql` (Hito 3)                |
| `08-reportes-hito3.txt`              | Los cuatro reportes sobre la base ya migrada (22, 2, 3 y 4 filas)                               |
| `09-pruebas-programacion-hito4.txt`  | Pruebas de funciones, procedimientos y trigger (casos válidos y rechazados)                     |
| `10-pruebas-permisos-hito5.txt`      | Batería de 93 pruebas de permisos de los roles (`RESUMEN: 93 pruebas, 0 fallos`)                |

La tabla de verificación de la parte B de S16 está en `entregas/S16/verificacion-parte-b.md`.