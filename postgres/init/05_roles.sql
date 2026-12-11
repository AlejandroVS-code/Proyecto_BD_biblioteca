-- roles.sql: roles de PostgreSQL por perfil y sus permisos minimos (Hito 5, S25 parte B)
--
-- Uso (desde la carpeta del proyecto, con el contenedor arriba):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/roles.sql
-- Una copia identica vive en postgres/init/05_roles.sql para el arranque limpio.
--
-- Requiere que ya esten cargados, en este orden: 01_esquema, 02_roles, 03_programacion y
-- vistas-funciones-api.sql. Se puede correr cuantas veces haga falta: borra los roles si existen.
-- Si se recrea el esquema (01_esquema.sql) o las vistas, hay que volver a correrlo.
--
-- Los roles son del SERVIDOR, no del esquema. Si una base de copia (por ejemplo "copia", del
-- respaldo de S25) tiene permisos otorgados a estos roles, el DROP ROLE de abajo falla hasta
-- que esa base se borre (DROP DATABASE copia).
--
-- Las contrasenas de abajo son de DESARROLLO (solo para el curso). La API las lee de variables
-- de entorno con estos valores por defecto y nunca se conecta como "curso".
--
-- Cada bloque dice que columna de la matriz de permisos implementa.

\set ON_ERROR_STOP on
SET search_path TO biblioteca, public;

-- ============================================================================================
-- 0. Borrar los roles si existen (para poder correr el archivo varias veces)
-- ============================================================================================
DO $$
DECLARE
    r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['biblio_lector', 'biblio_bibliotecario', 'biblio_administrador',
                             'biblio_auditor', 'biblio_autenticador']
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('DROP OWNED BY %I', r);
            EXECUTE format('DROP ROLE %I', r);
        END IF;
    END LOOP;
END
$$;

-- ============================================================================================
-- 1. Los cinco roles: cuatro perfiles + el rol del login. Ninguno es superusuario, ninguno
--    puede crear bases ni roles, y ninguno es dueno de tablas ni de rutinas.
-- ============================================================================================
CREATE ROLE biblio_lector       LOGIN PASSWORD 'lector2026'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE biblio_bibliotecario LOGIN PASSWORD 'bibliotecario2026'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE biblio_administrador LOGIN PASSWORD 'administrador2026'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE biblio_auditor      LOGIN PASSWORD 'auditor2026'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE biblio_autenticador LOGIN PASSWORD 'autenticador2026'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

-- ============================================================================================
-- 2. Primera puerta: el esquema y las rutinas
--    PostgreSQL da EXECUTE a PUBLIC sobre toda rutina nueva; se quita, y cada rol recibe
--    solo las suyas. Lo mismo para las rutinas que se creen despues (default privileges).
-- ============================================================================================
GRANT USAGE ON SCHEMA biblioteca
    TO biblio_lector, biblio_bibliotecario, biblio_administrador, biblio_auditor, biblio_autenticador;

REVOKE ALL     ON ALL TABLES    IN SCHEMA biblioteca FROM PUBLIC;
REVOKE EXECUTE ON ALL ROUTINES  IN SCHEMA biblioteca FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA biblioteca REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- ============================================================================================
-- 3. biblio_lector: consulta el catalogo y su propio historial (incluida su mora)
--    Matriz: catalogo = S; mis_prestamos = E. Nada sobre cuenta, prestamo ni devolucion.
-- ============================================================================================
GRANT SELECT  ON catalogo                  TO biblio_lector;
GRANT EXECUTE ON FUNCTION mis_prestamos(integer) TO biblio_lector;

-- ============================================================================================
-- 4. biblio_bibliotecario: opera el mostrador
--    Libros y ejemplares: acceso directo, sin DELETE (la baja es UPDATE libro SET activo = false).
--    Lectores, prestamos y devoluciones: SOLO por procedimiento (SECURITY DEFINER).
--    No ve cuenta ni contrasena, ni cuentas de otros perfiles, ni los reportes.
-- ============================================================================================
GRANT SELECT, INSERT         ON categoria TO biblio_bibliotecario;
GRANT SELECT, INSERT, UPDATE ON libro     TO biblio_bibliotecario;
GRANT SELECT, INSERT         ON ejemplar  TO biblio_bibliotecario;
GRANT UPDATE (estado)        ON ejemplar  TO biblio_bibliotecario;

GRANT SELECT ON libro_disponibilidad, ejemplar_con_disponibilidad,
                catalogo, lectores, prestamo_detalle
    TO biblio_bibliotecario;

GRANT EXECUTE ON PROCEDURE registrar_prestamo(integer, integer, integer, integer)  TO biblio_bibliotecario;
GRANT EXECUTE ON PROCEDURE registrar_devolucion(integer, integer, varchar)         TO biblio_bibliotecario;
GRANT EXECUTE ON PROCEDURE crear_lector(integer, varchar, varchar, varchar, varchar, varchar, varchar)
    TO biblio_bibliotecario;
GRANT EXECUTE ON PROCEDURE editar_lector(integer, varchar, varchar, varchar, varchar, varchar)
    TO biblio_bibliotecario;
GRANT EXECUTE ON PROCEDURE inactivar_lector(integer, varchar)                       TO biblio_bibliotecario;

-- ============================================================================================
-- 5. biblio_administrador: solo cuentas de BIBLIOTECARIO (crear, editar, activar/desactivar)
--    No toca libros, prestamos ni reportes (documento del proyecto, seccion 4).
-- ============================================================================================
GRANT SELECT ON cuenta_bibliotecario TO biblio_administrador;

GRANT EXECUTE ON PROCEDURE crear_cuenta_bibliotecario(integer, varchar, varchar, varchar, varchar, varchar, varchar, varchar)
    TO biblio_administrador;
GRANT EXECUTE ON PROCEDURE editar_cuenta_bibliotecario(integer, integer, varchar, varchar, varchar, varchar)
    TO biblio_administrador;
GRANT EXECUTE ON PROCEDURE cambiar_estado_cuenta_bibliotecario(integer, integer, boolean)
    TO biblio_administrador;

-- ============================================================================================
-- 6. biblio_auditor: solo lectura de los cuatro reportes (vistas); ninguna tabla
-- ============================================================================================
GRANT SELECT ON top_libros, lectores_que_mas_leen, morosos, avisos_mora TO biblio_auditor;

-- ============================================================================================
-- 7. biblio_autenticador: rol del login. Su unico permiso es la funcion que lee el hash.
--    Ningun otro rol puede leer la columna cuenta.contrasena.
-- ============================================================================================
GRANT EXECUTE ON FUNCTION cuenta_para_login(varchar) TO biblio_autenticador;
