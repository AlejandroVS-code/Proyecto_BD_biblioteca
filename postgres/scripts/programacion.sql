-- programacion.sql: funciones, procedimientos y trigger de negocio (S22, parte B / Hito 4)
--
-- Uso (desde la carpeta del proyecto, con el contenedor arriba):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/programacion.sql
--
-- Se puede correr varias veces: usa CREATE OR REPLACE y DROP TRIGGER IF EXISTS.
-- Una copia identica vive en postgres/init/03_programacion.sql para el arranque limpio.

\set ON_ERROR_STOP on
SET search_path TO biblioteca, public;

-- Funcion de apoyo: devuelve true si el ejemplar existe, esta en buen estado fisico,
-- su libro esta activo y no tiene ningun prestamo abierto (sin fila en devolucion).
CREATE OR REPLACE FUNCTION ejemplar_disponible(p_id_ejemplar integer)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM ejemplar e
        JOIN libro l ON l.id_libro = e.id_libro
        WHERE e.id_ejemplar = p_id_ejemplar
          AND e.estado = 'bueno'
          AND l.activo
          AND NOT EXISTS (
              SELECT 1
              FROM prestamo p
              WHERE p.id_ejemplar = e.id_ejemplar
                AND NOT EXISTS (
                    SELECT 1
                    FROM devolucion d
                    WHERE d.id_prestamo = p.id_prestamo
                )
          )
    );
$$;

-- Funcion de apoyo: devuelve true si el lector tiene al menos un prestamo abierto
-- vencido (fecha_limite < CURRENT_DATE; los que vencen hoy no cuentan como mora).
CREATE OR REPLACE FUNCTION lector_en_mora(p_id_lector integer)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM prestamo p
        WHERE p.id_usuario_lector = p_id_lector
          AND p.fecha_limite < CURRENT_DATE
          AND NOT EXISTS (
              SELECT 1
              FROM devolucion d
              WHERE d.id_prestamo = p.id_prestamo
          )
    );
$$;

-- Trigger de integridad: respalda en la base la regla pendiente del Hito 3
-- ("un ejemplar no puede tener dos prestamos abiertos") y evita prestar copias
-- dañadas, perdidas o de libros inactivos, incluso en INSERT directos.
CREATE OR REPLACE FUNCTION validar_prestamo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_estado       varchar;
    v_libro_activo boolean;
BEGIN
    IF NEW.fecha_limite < NEW.fecha_prestamo THEN
        RAISE EXCEPTION 'La fecha limite (%) no puede ser anterior a la fecha de prestamo (%)',
                        NEW.fecha_limite, NEW.fecha_prestamo;
    END IF;

    SELECT e.estado, l.activo
    INTO v_estado, v_libro_activo
    FROM ejemplar e
    JOIN libro l ON l.id_libro = e.id_libro
    WHERE e.id_ejemplar = NEW.id_ejemplar;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El ejemplar % no existe', NEW.id_ejemplar;
    END IF;

    IF NOT v_libro_activo THEN
        RAISE EXCEPTION 'El libro del ejemplar % esta inactivo', NEW.id_ejemplar;
    END IF;

    IF v_estado <> 'bueno' THEN
        RAISE EXCEPTION 'El ejemplar % no esta en buen estado fisico (estado: %)',
                        NEW.id_ejemplar, v_estado;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM prestamo p
        WHERE p.id_ejemplar = NEW.id_ejemplar
          AND NOT EXISTS (
              SELECT 1
              FROM devolucion d
              WHERE d.id_prestamo = p.id_prestamo
          )
    ) THEN
        RAISE EXCEPTION 'El ejemplar % ya tiene un prestamo abierto', NEW.id_ejemplar;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prestamo_validar_trg ON prestamo;
CREATE TRIGGER prestamo_validar_trg
BEFORE INSERT ON prestamo
FOR EACH ROW
EXECUTE FUNCTION validar_prestamo();

-- Procedimiento operativo: registra un nuevo prestamo validando cuenta activa del lector,
-- ausencia de mora, permisos del personal que registra y disponibilidad del ejemplar.
CREATE OR REPLACE PROCEDURE registrar_prestamo(
    p_id_lector   integer,
    p_id_registra integer,
    p_id_ejemplar integer,
    p_dias        integer DEFAULT 14
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_activa boolean;
    v_rol    varchar;
BEGIN
    IF p_dias IS NULL OR p_dias <= 0 THEN
        RAISE EXCEPTION 'El plazo del prestamo debe ser mayor a 0 dias';
    END IF;

    SELECT c.activa, r.nombre
    INTO v_activa, v_rol
    FROM cuenta c
    JOIN rol r ON r.id_rol = c.id_rol
    WHERE c.id_usuario = p_id_lector;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cuenta del lector % no existe', p_id_lector;
    END IF;
    IF v_rol <> 'lector' THEN
        RAISE EXCEPTION 'La cuenta % no corresponde a un lector (rol: %)', p_id_lector, v_rol;
    END IF;
    IF NOT v_activa THEN
        RAISE EXCEPTION 'La cuenta del lector % esta desactivada', p_id_lector;
    END IF;

    IF lector_en_mora(p_id_lector) THEN
        RAISE EXCEPTION 'El lector % tiene prestamos en mora y no puede solicitar nuevos prestamos',
                        p_id_lector;
    END IF;

    SELECT c.activa, r.nombre
    INTO v_activa, v_rol
    FROM cuenta c
    JOIN rol r ON r.id_rol = c.id_rol
    WHERE c.id_usuario = p_id_registra;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cuenta que registra (%) no existe', p_id_registra;
    END IF;
    IF NOT v_activa THEN
        RAISE EXCEPTION 'La cuenta que registra (%) esta desactivada', p_id_registra;
    END IF;
    IF v_rol NOT IN ('bibliotecario', 'administrador') THEN
        RAISE EXCEPTION 'El usuario % no tiene permisos para registrar prestamos', p_id_registra;
    END IF;

    IF NOT ejemplar_disponible(p_id_ejemplar) THEN
        RAISE EXCEPTION 'El ejemplar % no esta disponible para prestamo', p_id_ejemplar;
    END IF;

    INSERT INTO prestamo (id_usuario_lector, id_usuario_registra, id_ejemplar, fecha_prestamo, fecha_limite)
    VALUES (p_id_lector, p_id_registra, p_id_ejemplar, CURRENT_DATE, CURRENT_DATE + p_dias);
END;
$$;

-- Procedimiento operativo: registra la devolucion de un prestamo abierto y, si la copia
-- regresa dañada o perdida, actualiza su condicion fisica en ejemplar.estado.
CREATE OR REPLACE PROCEDURE registrar_devolucion(
    p_id_prestamo     integer,
    p_id_registra     integer,
    p_estado_ejemplar varchar DEFAULT 'bueno'
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_activa      boolean;
    v_rol         varchar;
    v_id_ejemplar integer;
BEGIN
    IF p_estado_ejemplar NOT IN ('bueno', 'dañado', 'perdido') THEN
        RAISE EXCEPTION 'Estado de ejemplar no valido: %', p_estado_ejemplar;
    END IF;

    SELECT c.activa, r.nombre
    INTO v_activa, v_rol
    FROM cuenta c
    JOIN rol r ON r.id_rol = c.id_rol
    WHERE c.id_usuario = p_id_registra;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cuenta que registra (%) no existe', p_id_registra;
    END IF;
    IF NOT v_activa THEN
        RAISE EXCEPTION 'La cuenta que registra (%) esta desactivada', p_id_registra;
    END IF;
    IF v_rol NOT IN ('bibliotecario', 'administrador') THEN
        RAISE EXCEPTION 'El usuario % no tiene permisos para registrar devoluciones', p_id_registra;
    END IF;

    SELECT id_ejemplar
    INTO v_id_ejemplar
    FROM prestamo
    WHERE id_prestamo = p_id_prestamo;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El prestamo % no existe', p_id_prestamo;
    END IF;

    IF EXISTS (SELECT 1 FROM devolucion WHERE id_prestamo = p_id_prestamo) THEN
        RAISE EXCEPTION 'El prestamo % ya tiene una devolucion registrada', p_id_prestamo;
    END IF;

    INSERT INTO devolucion (id_prestamo, id_usuario_registra, fecha_devolucion, estado_ejemplar)
    VALUES (p_id_prestamo, p_id_registra, CURRENT_DATE, p_estado_ejemplar);

    IF p_estado_ejemplar <> 'bueno' THEN
        UPDATE ejemplar
        SET estado = p_estado_ejemplar
        WHERE id_ejemplar = v_id_ejemplar;
    END IF;
END;
$$;
