-- pruebas-permisos.sql: bateria de pruebas de los roles del proyecto (Hito 5, S25 parte B)
--
-- Uso (desde la carpeta del proyecto, con el contenedor arriba y roles.sql ya corrido):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql
--
-- Como funciona:
--   * Todo corre dentro de una transaccion que termina en ROLLBACK: la bateria crea sus propios
--     datos de prueba (cuentas y libros con prefijo "zz"), no depende de datos-prueba.sql y no
--     deja NADA en la base. Se puede correr cuantas veces se quiera.
--   * Cada prueba es una linea  SELECT public.probar(descripcion, esperado, sentencia [, texto]);
--     "esperado" es 'ok' (debe pasar) o el SQLSTATE del error que debe dar:
--         42501 = permission denied         42703 = la columna no existe (la vista no la tiene)
--         P0001 = regla de negocio violada  P0002 = no existe (lo traduce la API a 404)
--         23505 = clave repetida
--     Un "debe fallar" solo cuenta como bueno si falla con ESE codigo, no con cualquier otro.
--   * Las sentencias "que deben fallar" y modifican datos llevan WHERE false: el permiso se revisa
--     igual, pero si por un error de permisos pasaran, no tocarian los datos de las demas pruebas.
--   * Cada linea imprime OK o FALLO. Al final hay un resumen; si hay algun FALLO el script
--     termina con error (psql sale con codigo distinto de 0).
--   * Los roles se prueban con SET ROLE (igual que S25). Un cliente real, como la API, se
--     conecta con el rol directamente; el efecto sobre los permisos es el mismo.
--
-- Limites conocidos (se explican en el README):
--   * Los roles son por PERFIL, no por persona: biblio_lector es compartido por todos los
--     lectores. La base no puede impedir que ese rol pida el historial de otro lector; eso lo
--     garantiza la API, que pasa siempre el id de la SESION a mis_prestamos().
--   * Lo mismo con p_id_registra en los procedimientos: la base valida que sea personal activo
--     con el rol correcto, pero no que sea quien llama; la API pasa siempre el id de la sesion.

\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned

BEGIN;
SET search_path TO biblioteca, public;

-- ============================================================================================
-- Auxiliares de la bateria (se crean dentro de la transaccion y desaparecen con el ROLLBACK)
-- ============================================================================================
CREATE FUNCTION public.probar_contar(p_bien boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('probar.total',
        (coalesce(nullif(current_setting('probar.total', true), ''), '0')::int + 1)::text, false);
    IF NOT p_bien THEN
        PERFORM set_config('probar.fallos',
            (coalesce(nullif(current_setting('probar.fallos', true), ''), '0')::int + 1)::text, false);
    END IF;
END;
$$;

-- Ejecuta una sentencia y compara el resultado con lo esperado ('ok' o un SQLSTATE).
-- p_texto (opcional): fragmento que debe aparecer en el mensaje de error.
CREATE FUNCTION public.probar(p_desc text, p_esperado text, p_sql text, p_texto text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
    v_obtenido text := 'ok';
    v_msg      text := '';
    v_bien     boolean;
BEGIN
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        v_obtenido := SQLSTATE;
        v_msg      := SQLERRM;
    END;
    v_bien := v_obtenido = p_esperado
              AND (p_texto IS NULL OR v_msg LIKE '%' || p_texto || '%');
    PERFORM public.probar_contar(v_bien);
    RETURN format('%s %-21s esperado %-5s obtenido %-5s %s%s',
                  CASE WHEN v_bien THEN 'OK   ' ELSE 'FALLO' END,
                  current_user, p_esperado, v_obtenido, p_desc,
                  CASE WHEN v_msg <> '' THEN '   [' || v_msg || ']' ELSE '' END);
END;
$$;

-- Ejecuta una consulta y compara cuantas filas devuelve.
CREATE FUNCTION public.probar_filas(p_desc text, p_sql text, p_esperadas integer)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
    v_n    integer;
    v_msg  text := '';
    v_bien boolean;
BEGIN
    BEGIN
        EXECUTE format('SELECT count(*) FROM (%s) t', p_sql) INTO v_n;
    EXCEPTION WHEN OTHERS THEN
        v_n := NULL;
        v_msg := SQLSTATE || ' ' || SQLERRM;
    END;
    v_bien := v_n IS NOT DISTINCT FROM p_esperadas;
    PERFORM public.probar_contar(v_bien);
    RETURN format('%s %-21s esperado %s fila(s), obtenido %s  %s%s',
                  CASE WHEN v_bien THEN 'OK   ' ELSE 'FALLO' END,
                  current_user, p_esperadas, coalesce(v_n::text, 'error'), p_desc,
                  CASE WHEN v_msg <> '' THEN '   [' || v_msg || ']' ELSE '' END);
END;
$$;

-- ============================================================================================
-- Datos de prueba propios (como curso, dueno de las tablas)
--   zz_admin (administrador), zz_bib (bibliotecario), zz_aud (auditor),
--   zz_lector1 y zz_lector2 (lectores); zz_lector2 tiene un prestamo vencido (en mora).
--   Libro A con dos copias (ZZ-001, ZZ-002) y libro B con una (ZZ-003, la del prestamo vencido).
-- ============================================================================================
SELECT crypt('zz-clave-123', gen_salt('bf', 4)) AS hash_zz \gset

INSERT INTO categoria (nombre) VALUES ('zz-prueba');
INSERT INTO libro (id_categoria, isbn, titulo, autor, anio_publicacion)
SELECT id_categoria, v.isbn, v.titulo, 'Autor zz', 2000
FROM   categoria, (VALUES ('9789999999991', 'zz Libro A'), ('9789999999992', 'zz Libro B')) AS v(isbn, titulo)
WHERE  nombre = 'zz-prueba';
INSERT INTO ejemplar (id_libro, codigo, estado)
SELECT l.id_libro, v.codigo, 'bueno'
FROM   (VALUES ('9789999999991', 'ZZ-001'), ('9789999999991', 'ZZ-002'), ('9789999999992', 'ZZ-003'))
       AS v(isbn, codigo)
JOIN   libro l ON l.isbn = v.isbn;

INSERT INTO cuenta (id_rol, usuario, documento, contrasena, nombres, apellidos, correo, telefono)
SELECT r.id_rol, v.usuario, v.documento, :'hash_zz', v.nombres, 'Prueba',
       v.usuario || '@correo-ejemplo.edu.co', v.telefono
FROM   (VALUES ('administrador', 'zz_admin',  '9000000001', 'Zeta Admin',  '3000000001'),
               ('bibliotecario', 'zz_bib',    '9000000002', 'Zeta Biblio', '3000000002'),
               ('auditor',       'zz_aud',    '9000000003', 'Zeta Audit',  '3000000003'),
               ('lector',        'zz_lector1','9000000011', 'Zeta Uno',    '3000000011'),
               ('lector',        'zz_lector2','9000000012', 'Zeta Dos',    '3000000012'))
       AS v(rol, usuario, documento, nombres, telefono)
JOIN   rol r ON r.nombre = v.rol;

SELECT (SELECT id_usuario FROM cuenta WHERE usuario = 'zz_admin')   AS id_admin,
       (SELECT id_usuario FROM cuenta WHERE usuario = 'zz_bib')     AS id_bib,
       (SELECT id_usuario FROM cuenta WHERE usuario = 'zz_lector1') AS id_l1,
       (SELECT id_usuario FROM cuenta WHERE usuario = 'zz_lector2') AS id_l2,
       (SELECT id_ejemplar FROM ejemplar WHERE codigo = 'ZZ-001')   AS id_ej1,
       (SELECT id_ejemplar FROM ejemplar WHERE codigo = 'ZZ-002')   AS id_ej2,
       (SELECT id_ejemplar FROM ejemplar WHERE codigo = 'ZZ-003')   AS id_ej3 \gset

-- Prestamo vencido hace 16 dias, sin devolver: deja a zz_lector2 en mora (insert directo, como curso)
INSERT INTO prestamo (id_usuario_lector, id_usuario_registra, id_ejemplar, fecha_prestamo, fecha_limite)
VALUES (:id_l2, :id_bib, :id_ej3, CURRENT_DATE - 30, CURRENT_DATE - 16);

\echo
\echo ==== Aviso: sale una linea por prueba. Todas deben empezar con OK. ====

-- ============================================================================================
-- Verificacion general (como curso): ningun rol es superusuario y PUBLIC no ejecuta nada
-- ============================================================================================
\echo
\echo -- Roles y rutinas
SELECT public.probar_filas('hay 5 roles biblio_*',
    $$SELECT 1 FROM pg_roles WHERE rolname LIKE 'biblio\_%'$$, 5);
SELECT public.probar_filas('ningun rol biblio_* es superusuario ni puede crear bases o roles',
    $$SELECT 1 FROM pg_roles WHERE rolname LIKE 'biblio\_%' AND (rolsuper OR rolcreatedb OR rolcreaterole)$$, 0);
SELECT public.probar_filas('ningun rol biblio_* es dueno de tablas del esquema',
    $$SELECT 1 FROM pg_tables WHERE schemaname = 'biblioteca' AND tableowner LIKE 'biblio\_%'$$, 0);
SELECT public.probar_filas('PUBLIC no tiene EXECUTE sobre ninguna rutina del esquema',
    $$SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'biblioteca' AND has_function_privilege('public', p.oid, 'EXECUTE')$$, 0);
SELECT public.probar_filas('los procedimientos que son puerta son SECURITY DEFINER con search_path fijo',
    $$SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'biblioteca' AND p.prosecdef AND p.proconfig::text LIKE '%search_path=biblioteca, pg_temp%'
        AND p.proname IN ('registrar_prestamo','registrar_devolucion','crear_lector','editar_lector',
                          'inactivar_lector','crear_cuenta_bibliotecario','editar_cuenta_bibliotecario',
                          'cambiar_estado_cuenta_bibliotecario','cuenta_para_login','mis_prestamos')$$, 10);

-- ============================================================================================
-- LECTOR: consulta el catalogo y su propio historial; nada mas
-- ============================================================================================
\echo
\echo -- biblio_lector
SET ROLE biblio_lector;

SELECT public.probar('PASA: ve el catalogo', 'ok', $$SELECT * FROM catalogo$$);
SELECT public.probar_filas('PASA: el catalogo trae el libro A con 2 copias disponibles',
    $$SELECT 1 FROM catalogo WHERE isbn = '9789999999991' AND ejemplares = 2 AND disponibles = 2$$, 1);
SELECT public.probar('PASA: ve su historial con mis_prestamos(su id)', 'ok',
    format('SELECT * FROM mis_prestamos(%s)', :id_l2));
SELECT public.probar_filas('PASA: el historial de zz_lector2 trae su prestamo vencido, marcado en mora',
    format('SELECT 1 FROM mis_prestamos(%s) WHERE en_mora', :id_l2), 1);

SELECT public.probar('FALLA: no lee la tabla cuenta', '42501', $$SELECT * FROM cuenta$$);
SELECT public.probar('FALLA: no lee contrasena', '42501', $$SELECT contrasena FROM cuenta$$);
SELECT public.probar('FALLA: no lee prestamo_con_estado', '42501', $$SELECT * FROM prestamo_con_estado$$);
SELECT public.probar('FALLA: no ve la lista de lectores', '42501', $$SELECT * FROM lectores$$);
SELECT public.probar('FALLA: no ve los reportes', '42501', $$SELECT * FROM top_libros$$);
SELECT public.probar('FALLA: no puede modificar libros', '42501', $$UPDATE libro SET titulo = 'x' WHERE false$$);
SELECT public.probar('FALLA: no registra prestamos', '42501',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_bib, :id_ej1));
SELECT public.probar('FALLA: no usa la funcion del login', '42501', $$SELECT * FROM cuenta_para_login('zz_bib')$$);
SELECT public.probar('FALLA: no llama funciones internas (PUBLIC no tiene EXECUTE)', '42501',
    format('SELECT lector_en_mora(%s)', :id_l2));

RESET ROLE;

-- ============================================================================================
-- BIBLIOTECARIO: libros y ejemplares directo; lectores, prestamos y devoluciones por procedimiento
-- ============================================================================================
\echo
\echo -- biblio_bibliotecario
SET ROLE biblio_bibliotecario;

-- Libros y ejemplares (acceso directo, sin DELETE)
SELECT public.probar('PASA: da de alta un libro', 'ok',
    $$INSERT INTO libro (id_categoria, isbn, titulo, autor, anio_publicacion)
      SELECT id_categoria, '9789999999993', 'zz Libro C', 'Autor zz', 2001 FROM categoria WHERE nombre = 'zz-prueba'$$);
SELECT public.probar('PASA: da de baja un libro (UPDATE activo = false)', 'ok',
    $$UPDATE libro SET activo = false WHERE isbn = '9789999999993'$$);
SELECT public.probar('PASA: agrega un ejemplar', 'ok',
    $$INSERT INTO ejemplar (id_libro, codigo, estado) SELECT id_libro, 'ZZ-004', 'bueno' FROM libro WHERE isbn = '9789999999991'$$);
SELECT public.probar('PASA: cambia el estado fisico de un ejemplar', 'ok',
    $$UPDATE ejemplar SET estado = 'perdido' WHERE codigo = 'ZZ-004'$$);
SELECT public.probar('FALLA: no borra libros', '42501', $$DELETE FROM libro WHERE isbn = '9789999999993'$$);
SELECT public.probar('FALLA: no cambia otra columna de ejemplar (solo estado)', '42501',
    $$UPDATE ejemplar SET codigo = 'ZZ-999' WHERE codigo = 'ZZ-004'$$);

-- Lo que ve y lo que no
-- Ojo: se usa SELECT * (todas las columnas). Con count(*) PostgreSQL descarta las columnas que no
-- se piden y no revisa los permisos de las funciones que esas columnas llaman.
SELECT public.probar('PASA: ve la lista de lectores (todas las columnas)', 'ok', $$SELECT * FROM lectores$$);
SELECT public.probar_filas('PASA: zz_lector2 sale con en_mora = true',
    $$SELECT 1 FROM lectores WHERE documento = '9000000012' AND en_mora$$, 1);
SELECT public.probar_filas('PASA: zz_lector1 sale con en_mora = false',
    $$SELECT 1 FROM lectores WHERE documento = '9000000011' AND NOT en_mora$$, 1);
SELECT public.probar('PASA: ve los prestamos con su detalle', 'ok', $$SELECT * FROM prestamo_detalle$$);
SELECT public.probar('PASA: ve la disponibilidad de libros', 'ok', $$SELECT * FROM libro_disponibilidad$$);
SELECT public.probar('PASA: ve la disponibilidad de ejemplares', 'ok', $$SELECT * FROM ejemplar_con_disponibilidad$$);
SELECT public.probar('PASA: ve el catalogo', 'ok', $$SELECT * FROM catalogo$$);
SELECT public.probar('FALLA: no lee la tabla cuenta', '42501', $$SELECT * FROM cuenta$$);
SELECT public.probar('FALLA: la vista lectores no tiene contrasena', '42703', $$SELECT contrasena FROM lectores$$);
SELECT public.probar('FALLA: no ve cuentas de bibliotecario', '42501', $$SELECT * FROM cuenta_bibliotecario$$);
SELECT public.probar('FALLA: no ve los reportes agregados', '42501', $$SELECT * FROM avisos_mora$$);

-- Prestamos y devoluciones: solo por procedimiento
SELECT public.probar('FALLA: no inserta prestamos directo', '42501',
    format('INSERT INTO prestamo (id_usuario_lector,id_usuario_registra,id_ejemplar,fecha_prestamo,fecha_limite) VALUES (%s,%s,%s,CURRENT_DATE,CURRENT_DATE+14)', :id_l1, :id_bib, :id_ej1));
SELECT public.probar('FALLA: no inserta devoluciones directo', '42501',
    format('INSERT INTO devolucion VALUES (1,%s,CURRENT_DATE,%L)', :id_bib, 'bueno'));
SELECT public.probar('FALLA: no borra prestamos', '42501', $$DELETE FROM prestamo WHERE false$$);
SELECT public.probar('PASA: registra un prestamo con el procedimiento (el trigger del Hito 4 corre en el INSERT)', 'ok',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_bib, :id_ej1));
SELECT public.probar('FALLA: el mismo ejemplar ya esta prestado', 'P0001',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_bib, :id_ej1), 'no esta disponible');
SELECT public.probar('FALLA: un lector en mora no recibe prestamos (regla del Hito 4)', 'P0001',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l2, :id_bib, :id_ej2), 'mora');
SELECT public.probar('FALLA: p_id_registra que no es personal (un lector) es rechazado', 'P0001',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_l2, :id_ej2), 'no tiene permisos');

RESET ROLE;
SELECT id_prestamo AS id_p1 FROM prestamo WHERE id_usuario_lector = :id_l1 AND id_ejemplar = :id_ej1 \gset
SET ROLE biblio_bibliotecario;

SELECT public.probar('PASA: registra la devolucion', 'ok',
    format('CALL registrar_devolucion(%s,%s,%L)', :id_p1, :id_bib, 'bueno'));
SELECT public.probar('FALLA: no se devuelve dos veces el mismo prestamo', 'P0001',
    format('CALL registrar_devolucion(%s,%s,%L)', :id_p1, :id_bib, 'bueno'), 'ya tiene una devolucion');
SELECT public.probar('FALLA: prestamo inexistente', 'P0001',
    format('CALL registrar_devolucion(%s,%s,%L)', 999999999, :id_bib, 'bueno'), 'no existe');

-- Lectores (por procedimiento: solo cuentas con rol lector)
SELECT public.probar('PASA: crea un lector', 'ok',
    format('CALL crear_lector(%s,%L,%L,%L,%L,%L,%L)', :id_bib, '9000000021', :'hash_zz',
           'Laura', 'Prueba', 'zz.laura@Correo-Ejemplo.edu.co', '3000000021'));
SELECT public.probar('FALLA: correo repetido (sin importar mayusculas)', '23505',
    format('CALL crear_lector(%s,%L,%L,%L,%L,%L,%L)', :id_bib, '9000000022', :'hash_zz',
           'Otra', 'Prueba', 'ZZ.LAURA@correo-ejemplo.edu.co', '3000000022'));
SELECT public.probar('FALLA: contrasena en texto plano no se acepta', 'P0001',
    format('CALL crear_lector(%s,%L,%L,%L,%L,%L,%L)', :id_bib, '9000000023', 'clave-en-texto-plano',
           'Otra', 'Prueba', 'zz.otra@correo-ejemplo.edu.co', '3000000023'), 'hash bcrypt');
SELECT public.probar('FALLA: documento de longitud invalida', 'P0001',
    format('CALL crear_lector(%s,%L,%L,%L,%L,%L,%L)', :id_bib, '123', :'hash_zz',
           'Otra', 'Prueba', 'zz.otra2@correo-ejemplo.edu.co', '3000000024'), 'documento');
SELECT public.probar('PASA: edita un lector', 'ok',
    format('CALL editar_lector(%s,%L,%L,%L,%L,%L)', :id_bib, '9000000011', 'Uno', 'Editado',
           'zz.uno@correo-ejemplo.edu.co', '3000000099'));
SELECT public.probar('PASA: inactiva un lector (nunca se borra)', 'ok',
    format('CALL inactivar_lector(%s,%L)', :id_bib, '9000000021'));
SELECT public.probar('FALLA: no edita a un administrador (no es lector)', 'P0002',
    format('CALL editar_lector(%s,%L,%L,%L,%L,%L)', :id_bib, '9000000001', 'Zeta', 'Hack',
           'hack@correo-ejemplo.edu.co', '3000000099'));
SELECT public.probar('FALLA: no inactiva a otro bibliotecario (no es lector)', 'P0002',
    format('CALL inactivar_lector(%s,%L)', :id_bib, '9000000002'));
SELECT public.probar('FALLA: no crea cuentas de bibliotecario', '42501',
    format('CALL crear_cuenta_bibliotecario(%s,%L,%L,%L,%L,%L,%L,%L)', :id_bib, 'zz_x', '9000000099',
           :'hash_zz', 'X', 'Y', 'zz.x@correo-ejemplo.edu.co', '3000000098'));

RESET ROLE;

-- ============================================================================================
-- ADMINISTRADOR: solo cuentas de bibliotecario
-- ============================================================================================
\echo
\echo -- biblio_administrador
SET ROLE biblio_administrador;

SELECT public.probar('PASA: ve su vista de cuentas de bibliotecario (todas las columnas)', 'ok',
    $$SELECT * FROM cuenta_bibliotecario$$);
SELECT public.probar_filas('PASA: ve la cuenta del bibliotecario zz_bib',
    $$SELECT 1 FROM cuenta_bibliotecario WHERE usuario = 'zz_bib'$$, 1);
SELECT public.probar_filas('PASA: no aparecen lectores ni otros perfiles en su vista',
    $$SELECT 1 FROM cuenta_bibliotecario WHERE usuario IN ('zz_lector1','zz_aud','zz_admin')$$, 0);
SELECT public.probar('PASA: crea una cuenta de bibliotecario', 'ok',
    format('CALL crear_cuenta_bibliotecario(%s,%L,%L,%L,%L,%L,%L,%L)', :id_admin, 'zz_nuevo', '9000000031',
           :'hash_zz', 'Nuevo', 'Prueba', 'zz.nuevo@correo-ejemplo.edu.co', '3000000031'));
SELECT id_usuario AS id_nuevo FROM cuenta_bibliotecario WHERE usuario = 'zz_nuevo' \gset
SELECT public.probar('PASA: edita la cuenta que creo', 'ok',
    format('CALL editar_cuenta_bibliotecario(%s,%s,%L,%L,%L,%L)', :id_admin, :id_nuevo, 'Nuevo', 'Editado',
           'zz.nuevo@correo-ejemplo.edu.co', '3000000032'));
SELECT public.probar('PASA: desactiva la cuenta', 'ok',
    format('CALL cambiar_estado_cuenta_bibliotecario(%s,%s,false)', :id_admin, :id_nuevo));

SELECT public.probar('FALLA: no lee la tabla cuenta', '42501', $$SELECT * FROM cuenta$$);
SELECT public.probar('FALLA: su vista no tiene contrasena', '42703', $$SELECT contrasena FROM cuenta_bibliotecario$$);
SELECT public.probar('FALLA: no ve lectores', '42501', $$SELECT * FROM lectores$$);
SELECT public.probar('FALLA: no ve libros', '42501', $$SELECT * FROM libro$$);
SELECT public.probar('FALLA: no ve los reportes', '42501', $$SELECT * FROM morosos$$);
SELECT public.probar('FALLA: no registra prestamos', '42501',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_admin, :id_ej2));
SELECT public.probar('FALLA: no inactiva lectores', '42501',
    format('CALL inactivar_lector(%s,%L)', :id_admin, '9000000011'));
SELECT public.probar('FALLA: no toca la cuenta de un lector (no es bibliotecario)', 'P0002',
    format('CALL cambiar_estado_cuenta_bibliotecario(%s,%s,false)', :id_admin, :id_l1));
SELECT public.probar('FALLA: contrasena en texto plano no se acepta', 'P0001',
    format('CALL crear_cuenta_bibliotecario(%s,%L,%L,%L,%L,%L,%L,%L)', :id_admin, 'zz_otro', '9000000032',
           'texto-plano', 'Otro', 'Prueba', 'zz.otro@correo-ejemplo.edu.co', '3000000033'), 'hash bcrypt');
SELECT public.probar('FALLA: p_id_registra que no es administrador es rechazado', 'P0001',
    format('CALL cambiar_estado_cuenta_bibliotecario(%s,%s,true)', :id_bib, :id_nuevo), 'no tiene permisos');

RESET ROLE;

-- ============================================================================================
-- AUDITOR: solo lectura de los cuatro reportes (vistas); ninguna tabla
-- ============================================================================================
\echo
\echo -- biblio_auditor
SET ROLE biblio_auditor;

SELECT public.probar('PASA: reporte 1, los libros mas prestados', 'ok', $$SELECT * FROM top_libros$$);
SELECT public.probar('PASA: reporte 2, los lectores que mas leen', 'ok', $$SELECT * FROM lectores_que_mas_leen$$);
SELECT public.probar('PASA: reporte 3, los morosos', 'ok', $$SELECT * FROM morosos$$);
SELECT public.probar_filas('PASA: reporte 4, el aviso de mora de zz_lector2 (con correo y telefono)',
    $$SELECT 1 FROM avisos_mora WHERE correo = 'zz_lector2@correo-ejemplo.edu.co' AND dias_mora = 16$$, 1);
SELECT public.probar_filas('PASA: zz_lector2 sale en el reporte de morosos',
    $$SELECT 1 FROM morosos WHERE documento = '9000000012'$$, 1);

SELECT public.probar('FALLA: no lee libro', '42501', $$SELECT * FROM libro$$);
SELECT public.probar('FALLA: no lee cuenta', '42501', $$SELECT * FROM cuenta$$);
SELECT public.probar('FALLA: no lee prestamo', '42501', $$SELECT * FROM prestamo$$);
SELECT public.probar('FALLA: no ve el catalogo', '42501', $$SELECT * FROM catalogo$$);
SELECT public.probar('FALLA: no ve la lista de lectores', '42501', $$SELECT * FROM lectores$$);
SELECT public.probar('FALLA: no modifica nada', '42501', $$UPDATE libro SET activo = false WHERE false$$);
SELECT public.probar('FALLA: no registra prestamos', '42501',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_bib, :id_ej2));

RESET ROLE;

-- ============================================================================================
-- AUTENTICADOR: el rol del login; su unica puerta es cuenta_para_login
-- ============================================================================================
\echo
\echo -- biblio_autenticador
SET ROLE biblio_autenticador;

SELECT public.probar_filas('PASA: el login encuentra la cuenta activa zz_bib',
    $$SELECT 1 FROM cuenta_para_login('zz_bib')$$, 1);
SELECT public.probar_filas('PASA: devuelve el perfil y el hash (la API compara con bcrypt)',
    $$SELECT 1 FROM cuenta_para_login('zz_bib') WHERE perfil = 'bibliotecario' AND contrasena LIKE '$2%'$$, 1);
SELECT public.probar_filas('PASA: una cuenta desactivada no entra (zz_nuevo, desactivada arriba)',
    $$SELECT 1 FROM cuenta_para_login('zz_nuevo')$$, 0);
SELECT public.probar_filas('PASA: un usuario inexistente da 0 filas, igual que uno desactivado',
    $$SELECT 1 FROM cuenta_para_login('no_existe_zz')$$, 0);

SELECT public.probar('FALLA: no lee la tabla cuenta', '42501', $$SELECT * FROM cuenta$$);
SELECT public.probar('FALLA: no lee la columna contrasena directamente', '42501', $$SELECT contrasena FROM cuenta$$);
SELECT public.probar('FALLA: no ve el catalogo', '42501', $$SELECT * FROM catalogo$$);
SELECT public.probar('FALLA: no ve cuentas de bibliotecario', '42501', $$SELECT * FROM cuenta_bibliotecario$$);
SELECT public.probar('FALLA: no registra prestamos', '42501',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_bib, :id_ej2));

RESET ROLE;

-- ============================================================================================
-- TRIGGER DEL HITO 4 disparado por un rol que NO es curso (defensa en profundidad)
--   registrar_prestamo ya revisa ejemplar_disponible() antes del INSERT, asi que en uso normal el
--   trigger prestamo_validar_trg nunca llega a rechazar nada. Para verlo disparar, dentro de esta
--   transaccion (que se deshace) se "descompone" esa funcion para que siempre diga que SI hay
--   disponibilidad. Entonces el bibliotecario llama al procedimiento sobre una copia YA prestada:
--   el procedimiento la deja pasar, y es el TRIGGER quien rechaza el INSERT.
--   Pregunta S25 A4(a), version de este proyecto: el trigger corre con los permisos del dueno
--   (el procedimiento es SECURITY DEFINER), no con los del bibliotecario, que ni siquiera tiene
--   INSERT sobre prestamo.
-- ============================================================================================
\echo
\echo -- Trigger prestamo_validar_trg disparado desde biblio_bibliotecario
CREATE OR REPLACE FUNCTION biblioteca.ejemplar_disponible(p_id_ejemplar integer)
RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;

SET ROLE biblio_bibliotecario;
SELECT public.probar('FALLA: con el chequeo del procedimiento anulado, el TRIGGER rechaza el prestamo doble', 'P0001',
    format('CALL registrar_prestamo(%s,%s,%s,14)', :id_l1, :id_bib, :id_ej3), 'ya tiene un prestamo abierto');
SELECT public.probar('FALLA: y sigue sin poder insertar directo (el permiso se revisa antes que el trigger)', '42501',
    format('INSERT INTO prestamo (id_usuario_lector,id_usuario_registra,id_ejemplar,fecha_prestamo,fecha_limite) VALUES (%s,%s,%s,CURRENT_DATE,CURRENT_DATE+14)', :id_l1, :id_bib, :id_ej3));
RESET ROLE;

-- ============================================================================================
-- Resumen
-- ============================================================================================
\echo
SELECT 'RESUMEN: ' || current_setting('probar.total') || ' pruebas, '
       || coalesce(nullif(current_setting('probar.fallos', true), ''), '0') || ' fallos';

DO $$
BEGIN
    IF coalesce(nullif(current_setting('probar.fallos', true), ''), '0')::int > 0 THEN
        RAISE EXCEPTION 'Hay pruebas de permisos que fallaron: revisar las lineas FALLO';
    END IF;
END
$$;

ROLLBACK;
