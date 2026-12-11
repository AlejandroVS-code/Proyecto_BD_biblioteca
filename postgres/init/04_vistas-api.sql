-- vistas-funciones-api.sql: objetos que necesita la API del Hito 5 (S25 parte B)
--
-- Uso (desde la carpeta del proyecto, con el contenedor arriba):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/vistas-funciones-api.sql
-- Una copia identica vive en postgres/init/04_vistas-api.sql para el arranque limpio.
--
-- Orden de ejecucion (siempre este):  01_esquema -> 02_roles -> 03_programacion
--                                     -> vistas-funciones-api -> roles
-- Se puede correr varias veces. Pero al borrar y recrear las vistas se pierden sus
-- permisos, y al correr de nuevo 03_programacion.sql las rutinas del Hito 4 vuelven a
-- ser SECURITY INVOKER: en ambos casos hay que volver a correr este archivo y despues roles.sql.
--
-- Todo lo que crea este archivo pertenece al usuario que lo corre (curso). Los roles de la
-- aplicacion NO son duenos de nada: solo reciben los permisos que otorga roles.sql.

\set ON_ERROR_STOP on
SET search_path TO biblioteca, public;

-- ============================================================================================
-- 1. VISTAS
--    Una vista corre con los permisos de su dueno: el rol que la lee no necesita acceso a las
--    tablas de abajo. Por eso el auditor puede leer los reportes sin tocar ninguna tabla, y
--    el bibliotecario ve a los lectores sin ver la columna contrasena.
-- ============================================================================================

DROP VIEW IF EXISTS catalogo, lectores, prestamo_detalle, cuenta_bibliotecario,
                    top_libros, lectores_que_mas_leen, morosos, avisos_mora;

-- Catalogo para el lector (y el bibliotecario): solo libros activos, con categoria y copias.
CREATE VIEW catalogo AS
SELECT l.isbn, l.titulo, l.autor, l.editorial, l.anio_publicacion,
       c.nombre AS categoria,
       v.ejemplares, v.disponibles
FROM   libro l
JOIN   categoria c            ON c.id_categoria = l.id_categoria
JOIN   libro_disponibilidad v ON v.id_libro     = l.id_libro
WHERE  l.activo
ORDER BY l.titulo;

-- Lectores para el bibliotecario: solo cuentas con rol lector, sin contrasena, con la mora.
-- OJO: una vista lee las tablas con los permisos de su dueno, pero EJECUTA las funciones con los
-- permisos de quien la consulta. Por eso en_mora no llama a lector_en_mora() (el bibliotecario no
-- tiene EXECUTE sobre las funciones internas): repite su misma regla, como ya hacen morosos y
-- avisos_mora. Si cambia la regla de mora, cambiarla tambien aqui.
CREATE VIEW lectores AS
SELECT c.id_usuario, c.documento, c.nombres, c.apellidos, c.correo, c.telefono,
       c.fecha_creacion, c.activa,
       EXISTS (SELECT 1
               FROM   prestamo p
               WHERE  p.id_usuario_lector = c.id_usuario
                 AND  p.fecha_limite < CURRENT_DATE
                 AND  NOT EXISTS (SELECT 1
                                  FROM   devolucion d
                                  WHERE  d.id_prestamo = p.id_prestamo)) AS en_mora
FROM   cuenta c
JOIN   rol r ON r.id_rol = c.id_rol
WHERE  r.nombre = 'lector'
ORDER BY c.apellidos, c.nombres;

-- Prestamos para el bibliotecario: cada prestamo con su lector, su libro y su estado.
CREATE VIEW prestamo_detalle AS
SELECT p.id_prestamo,
       c.documento                    AS documento_lector,
       c.nombres || ' ' || c.apellidos AS lector,
       l.isbn, l.titulo,
       e.codigo                       AS codigo_ejemplar,
       p.id_ejemplar,
       p.fecha_prestamo, p.fecha_limite, p.fecha_devolucion, p.estado,
       (p.estado = 'en_uso' AND p.fecha_limite < CURRENT_DATE) AS en_mora
FROM   prestamo_con_estado p
JOIN   cuenta   c ON c.id_usuario  = p.id_usuario_lector
JOIN   ejemplar e ON e.id_ejemplar = p.id_ejemplar
JOIN   libro    l ON l.id_libro    = e.id_libro
ORDER BY p.id_prestamo;

-- Cuentas de bibliotecario para el administrador: ni lectores, ni auditores, sin contrasena.
CREATE VIEW cuenta_bibliotecario AS
SELECT c.id_usuario, c.usuario, c.documento, c.nombres, c.apellidos, c.correo, c.telefono,
       c.fecha_creacion, c.activa, c.id_usuario_creador
FROM   cuenta c
JOIN   rol r ON r.id_rol = c.id_rol
WHERE  r.nombre = 'bibliotecario'
ORDER BY c.id_usuario;

-- --------------------------------------------------------------------------------------------
-- Los cuatro reportes del Hito 2 (reportes.sql), ahora como vistas para el auditor.
-- Las reglas y decisiones son las de reportes.sql; aqui solo cambia que se guardan como vista.
-- --------------------------------------------------------------------------------------------

-- Reporte 1. Los 20 libros mas prestados (con empates en el puesto 20).
CREATE VIEW top_libros AS
SELECT *
FROM (
    SELECT l.titulo, count(p.id_prestamo) AS prestamos
    FROM   libro l
    LEFT JOIN ejemplar e ON e.id_libro    = l.id_libro
    LEFT JOIN prestamo p ON p.id_ejemplar = e.id_ejemplar
    GROUP BY l.id_libro, l.titulo
    ORDER BY prestamos DESC
    FETCH FIRST 20 ROWS WITH TIES
) AS mas_prestados
ORDER BY prestamos DESC, titulo;

-- Reporte 2. El o los lectores con mas prestamos devueltos.
CREATE VIEW lectores_que_mas_leen AS
WITH leidos AS (
    SELECT p.id_usuario_lector, count(*) AS devueltos
    FROM   prestamo p
    JOIN   devolucion d ON d.id_prestamo = p.id_prestamo
    GROUP BY p.id_usuario_lector
)
SELECT c.nombres, c.apellidos, x.devueltos
FROM   leidos x
JOIN   cuenta c ON c.id_usuario = x.id_usuario_lector
WHERE  x.devueltos = (SELECT max(devueltos) FROM leidos)
ORDER BY c.apellidos;

-- Reporte 3. Lectores morosos, una fila por lector.
CREATE VIEW morosos AS
SELECT c.documento, c.nombres, c.apellidos
FROM   cuenta c
WHERE  EXISTS (SELECT 1
               FROM   prestamo p
               WHERE  p.id_usuario_lector = c.id_usuario
                 AND  p.fecha_limite < CURRENT_DATE
                 AND  NOT EXISTS (SELECT 1
                                  FROM   devolucion d
                                  WHERE  d.id_prestamo = p.id_prestamo))
ORDER BY c.apellidos;

-- Reporte 4. Prestamos en mora: la lista de notificacion (nombre, correo, telefono, libro, dias).
CREATE VIEW avisos_mora AS
SELECT c.nombres || ' ' || c.apellidos AS lector,
       c.correo,
       c.telefono,
       l.titulo,
       p.fecha_limite,
       CURRENT_DATE - p.fecha_limite   AS dias_mora
FROM   prestamo p
JOIN   cuenta   c ON c.id_usuario  = p.id_usuario_lector
JOIN   ejemplar e ON e.id_ejemplar = p.id_ejemplar
JOIN   libro    l ON l.id_libro    = e.id_libro
WHERE  p.fecha_limite < CURRENT_DATE
  AND  NOT EXISTS (SELECT 1
                   FROM   devolucion d
                   WHERE  d.id_prestamo = p.id_prestamo)
ORDER BY dias_mora DESC;

-- ============================================================================================
-- 2. FUNCIONES DE LECTURA (SECURITY DEFINER, con search_path fijo)
-- ============================================================================================

-- Login: la unica forma de leer un hash. Solo devuelve cuentas activas, asi que una cuenta
-- desactivada recibe el mismo "no existe" que un usuario inventado. La compara la API con bcrypt.
CREATE OR REPLACE FUNCTION cuenta_para_login(p_usuario varchar)
RETURNS TABLE (id_usuario integer, usuario varchar, contrasena varchar, perfil varchar,
               documento varchar, nombres varchar, apellidos varchar)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT c.id_usuario, c.usuario, c.contrasena, r.nombre,
           c.documento, c.nombres, c.apellidos
    FROM   cuenta c
    JOIN   rol r ON r.id_rol = c.id_rol
    WHERE  c.usuario = p_usuario
      AND  c.activa;
$$;

-- Historial de UN lector. La API pasa el id de la sesion, nunca uno que venga del cliente.
CREATE OR REPLACE FUNCTION mis_prestamos(p_id_usuario integer)
RETURNS TABLE (id_prestamo integer, isbn varchar, titulo varchar, codigo_ejemplar varchar,
               fecha_prestamo date, fecha_limite date, fecha_devolucion date,
               estado text, en_mora boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT p.id_prestamo, l.isbn, l.titulo, e.codigo,
           p.fecha_prestamo, p.fecha_limite, p.fecha_devolucion, p.estado,
           (p.estado = 'en_uso' AND p.fecha_limite < CURRENT_DATE)
    FROM   prestamo_con_estado p
    JOIN   ejemplar e ON e.id_ejemplar = p.id_ejemplar
    JOIN   libro    l ON l.id_libro    = e.id_libro
    WHERE  p.id_usuario_lector = p_id_usuario
    ORDER BY p.fecha_prestamo DESC, p.id_prestamo DESC;
$$;

-- ============================================================================================
-- 3. PROCEDIMIENTOS DEL HITO 4 COMO UNICA PUERTA A prestamo Y devolucion
--    No se edita 03_programacion.sql: se les cambia el atributo. Corren con los permisos de su
--    dueno, asi que el bibliotecario puede llamarlos sin tener INSERT sobre las tablas.
--    OJO: ambos reciben p_id_registra. Validan que sea personal activo, pero no que sea quien
--    llama; por eso la API debe pasar SIEMPRE el id de la sesion y nunca uno del cuerpo.
-- ============================================================================================

ALTER PROCEDURE registrar_prestamo(integer, integer, integer, integer)
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;

ALTER PROCEDURE registrar_devolucion(integer, integer, varchar)
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;

-- ============================================================================================
-- 4. GESTION DE CUENTAS POR PROCEDIMIENTO
--    lectores y personal comparten la tabla cuenta, y un permiso por columna no distingue
--    filas: con UPDATE sobre cuenta, un bibliotecario podria cambiar a un administrador.
--    Estos procedimientos revisan el rol de la cuenta destino.
--    Las contrasenas llegan YA con hash bcrypt (la API hace el bcrypt.hash); aqui solo se
--    comprueba que tengan forma de hash, para que nunca se guarde texto plano.
--    "No existe" se reporta con SQLSTATE P0002 (no_data_found): la API lo traduce a 404.
-- ============================================================================================

-- Auxiliar: exige que la cuenta p_id_usuario exista, este activa y tenga el rol pedido.
CREATE OR REPLACE FUNCTION exigir_rol_activo(p_id_usuario integer, p_rol varchar)
RETURNS void
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_activa boolean;
    v_rol    varchar;
BEGIN
    SELECT c.activa, r.nombre
    INTO v_activa, v_rol
    FROM cuenta c
    JOIN rol r ON r.id_rol = c.id_rol
    WHERE c.id_usuario = p_id_usuario;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cuenta que registra (%) no existe', p_id_usuario;
    END IF;
    IF NOT v_activa THEN
        RAISE EXCEPTION 'La cuenta que registra (%) esta desactivada', p_id_usuario;
    END IF;
    IF v_rol <> p_rol THEN
        RAISE EXCEPTION 'El usuario % no tiene permisos para esta operacion (se requiere rol %)',
                        p_id_usuario, p_rol;
    END IF;
END;
$$;

-- Auxiliar: valida los datos personales comunes (mismas reglas que la carga del Hito 2).
CREATE OR REPLACE FUNCTION validar_datos_cuenta(p_nombres varchar, p_apellidos varchar,
                                                p_correo varchar, p_telefono varchar)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    IF coalesce(trim(p_nombres), '') = '' THEN
        RAISE EXCEPTION 'nombres vacios';
    END IF;
    IF coalesce(trim(p_apellidos), '') = '' THEN
        RAISE EXCEPTION 'apellidos vacios';
    END IF;
    IF coalesce(trim(p_correo), '') = '' THEN
        RAISE EXCEPTION 'correo vacio';
    END IF;
    IF trim(p_correo) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'correo invalido';
    END IF;
    IF coalesce(trim(p_telefono), '') !~ '^[0-9]{7,10}$' THEN
        RAISE EXCEPTION 'telefono invalido';
    END IF;
END;
$$;

-- Auxiliar: la contrasena debe llegar como hash bcrypt ($2a$/$2b$/$2y$, costo, 53 caracteres).
CREATE OR REPLACE FUNCTION exigir_hash_bcrypt(p_hash varchar)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    IF p_hash IS NULL OR p_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' THEN
        RAISE EXCEPTION 'La contrasena debe llegar como hash bcrypt, no en texto plano';
    END IF;
END;
$$;

-- ---------------------------- lectores (los usa el bibliotecario) ---------------------------

-- Alta de lector. Como en la carga del Hito 2: usuario = documento, correo en minusculas.
CREATE OR REPLACE PROCEDURE crear_lector(
    p_id_registra     integer,
    p_documento       varchar,
    p_contrasena_hash varchar,
    p_nombres         varchar,
    p_apellidos       varchar,
    p_correo          varchar,
    p_telefono        varchar
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_documento varchar := trim(p_documento);
    v_id_rol    integer;
BEGIN
    PERFORM exigir_rol_activo(p_id_registra, 'bibliotecario');

    IF v_documento IS NULL OR v_documento !~ '^[0-9]{6,15}$' THEN
        RAISE EXCEPTION 'documento no numerico o de longitud invalida';
    END IF;
    PERFORM validar_datos_cuenta(p_nombres, p_apellidos, p_correo, p_telefono);
    PERFORM exigir_hash_bcrypt(p_contrasena_hash);

    SELECT id_rol INTO v_id_rol FROM rol WHERE nombre = 'lector';

    -- documento, usuario y correo repetidos los rechaza la base (SQLSTATE 23505)
    INSERT INTO cuenta (id_rol, id_usuario_creador, usuario, documento, contrasena,
                        nombres, apellidos, correo, telefono)
    VALUES (v_id_rol, p_id_registra, v_documento, v_documento, p_contrasena_hash,
            trim(p_nombres), trim(p_apellidos), lower(trim(p_correo)), trim(p_telefono));
END;
$$;

-- Edicion de lector (PUT: se envian todos los datos personales). El documento no cambia.
CREATE OR REPLACE PROCEDURE editar_lector(
    p_id_registra integer,
    p_documento   varchar,
    p_nombres     varchar,
    p_apellidos   varchar,
    p_correo      varchar,
    p_telefono    varchar
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_filas integer;
BEGIN
    PERFORM exigir_rol_activo(p_id_registra, 'bibliotecario');
    PERFORM validar_datos_cuenta(p_nombres, p_apellidos, p_correo, p_telefono);

    UPDATE cuenta c
    SET    nombres   = trim(p_nombres),
           apellidos = trim(p_apellidos),
           correo    = lower(trim(p_correo)),
           telefono  = trim(p_telefono)
    FROM   rol r
    WHERE  r.id_rol = c.id_rol
      AND  r.nombre = 'lector'
      AND  c.documento = trim(p_documento);

    GET DIAGNOSTICS v_filas = ROW_COUNT;
    IF v_filas = 0 THEN
        RAISE EXCEPTION 'El lector % no existe', p_documento USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;

-- Baja de lector: se inactiva (activa = false), nunca se borra: tiene historial de prestamos.
CREATE OR REPLACE PROCEDURE inactivar_lector(
    p_id_registra integer,
    p_documento   varchar
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_filas integer;
BEGIN
    PERFORM exigir_rol_activo(p_id_registra, 'bibliotecario');

    UPDATE cuenta c
    SET    activa = false
    FROM   rol r
    WHERE  r.id_rol = c.id_rol
      AND  r.nombre = 'lector'
      AND  c.documento = trim(p_documento);

    GET DIAGNOSTICS v_filas = ROW_COUNT;
    IF v_filas = 0 THEN
        RAISE EXCEPTION 'El lector % no existe', p_documento USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;

-- -------------------- cuentas de bibliotecario (las usa el administrador) -------------------

CREATE OR REPLACE PROCEDURE crear_cuenta_bibliotecario(
    p_id_registra     integer,
    p_usuario         varchar,
    p_documento       varchar,
    p_contrasena_hash varchar,
    p_nombres         varchar,
    p_apellidos       varchar,
    p_correo          varchar,
    p_telefono        varchar
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_documento varchar := trim(p_documento);
    v_id_rol    integer;
BEGIN
    PERFORM exigir_rol_activo(p_id_registra, 'administrador');

    IF coalesce(trim(p_usuario), '') = '' THEN
        RAISE EXCEPTION 'usuario vacio';
    END IF;
    IF v_documento IS NULL OR v_documento !~ '^[0-9]{6,15}$' THEN
        RAISE EXCEPTION 'documento no numerico o de longitud invalida';
    END IF;
    PERFORM validar_datos_cuenta(p_nombres, p_apellidos, p_correo, p_telefono);
    PERFORM exigir_hash_bcrypt(p_contrasena_hash);

    SELECT id_rol INTO v_id_rol FROM rol WHERE nombre = 'bibliotecario';

    INSERT INTO cuenta (id_rol, id_usuario_creador, usuario, documento, contrasena,
                        nombres, apellidos, correo, telefono)
    VALUES (v_id_rol, p_id_registra, trim(p_usuario), v_documento, p_contrasena_hash,
            trim(p_nombres), trim(p_apellidos), lower(trim(p_correo)), trim(p_telefono));
END;
$$;

CREATE OR REPLACE PROCEDURE editar_cuenta_bibliotecario(
    p_id_registra integer,
    p_id_usuario  integer,
    p_nombres     varchar,
    p_apellidos   varchar,
    p_correo      varchar,
    p_telefono    varchar
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_filas integer;
BEGIN
    PERFORM exigir_rol_activo(p_id_registra, 'administrador');
    PERFORM validar_datos_cuenta(p_nombres, p_apellidos, p_correo, p_telefono);

    UPDATE cuenta c
    SET    nombres   = trim(p_nombres),
           apellidos = trim(p_apellidos),
           correo    = lower(trim(p_correo)),
           telefono  = trim(p_telefono)
    FROM   rol r
    WHERE  r.id_rol = c.id_rol
      AND  r.nombre = 'bibliotecario'
      AND  c.id_usuario = p_id_usuario;

    GET DIAGNOSTICS v_filas = ROW_COUNT;
    IF v_filas = 0 THEN
        RAISE EXCEPTION 'La cuenta de bibliotecario % no existe', p_id_usuario
              USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;

CREATE OR REPLACE PROCEDURE cambiar_estado_cuenta_bibliotecario(
    p_id_registra integer,
    p_id_usuario  integer,
    p_activa      boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
DECLARE
    v_filas integer;
BEGIN
    PERFORM exigir_rol_activo(p_id_registra, 'administrador');
    IF p_activa IS NULL THEN
        RAISE EXCEPTION 'activa debe ser true o false';
    END IF;

    UPDATE cuenta c
    SET    activa = p_activa
    FROM   rol r
    WHERE  r.id_rol = c.id_rol
      AND  r.nombre = 'bibliotecario'
      AND  c.id_usuario = p_id_usuario;

    GET DIAGNOSTICS v_filas = ROW_COUNT;
    IF v_filas = 0 THEN
        RAISE EXCEPTION 'La cuenta de bibliotecario % no existe', p_id_usuario
              USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;
