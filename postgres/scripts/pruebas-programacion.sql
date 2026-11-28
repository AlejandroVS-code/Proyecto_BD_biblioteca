-- pruebas-programacion.sql: casos de prueba para funciones, procedimientos y trigger (S22, parte B / Hito 4)
-- Uso: docker compose exec -T postgres psql -U curso -d curso -P pager=off -f /scripts/pruebas-programacion.sql

\set ON_ERROR_STOP on
SET search_path TO biblioteca, public;

UPDATE ejemplar SET estado = 'bueno' WHERE codigo IN ('9780000000023-1', '9780000000024-1');
\i /scripts/datos-prueba.sql

-- Variables de apoyo para los CALL
SELECT id_usuario AS id_mariana   FROM cuenta WHERE documento = '1000000001' \gset
SELECT id_usuario AS id_santiago  FROM cuenta WHERE documento = '1000000002' \gset
SELECT id_usuario AS id_juandavid FROM cuenta WHERE documento = '1000000004' \gset
SELECT id_usuario AS id_sebastian FROM cuenta WHERE documento = '1000000006' \gset
SELECT id_usuario AS id_bib       FROM cuenta WHERE usuario = 'bib_prueba' \gset
SELECT id_ejemplar AS id_ej23     FROM ejemplar WHERE codigo = '9780000000023-1' \gset
SELECT id_ejemplar AS id_ej24     FROM ejemplar WHERE codigo = '9780000000024-1' \gset

\echo
\echo '=== 1. ESTADO INICIAL Y FUNCIONES DE APOYO ==='
-- Esperado: 9780000000001-4 -> disponible = false; 9780000000023-1 -> disponible = true
SELECT e.codigo, e.estado, ejemplar_disponible(e.id_ejemplar) AS disponible
FROM ejemplar e WHERE e.codigo IN ('9780000000001-4', '9780000000023-1') ORDER BY e.codigo;

-- Esperado: Mariana (f), Santiago (f), Juan David (t), Sebastian (f)
SELECT documento, nombres, lector_en_mora(id_usuario) AS en_mora
FROM cuenta WHERE documento IN ('1000000001', '1000000002', '1000000004', '1000000006') ORDER BY documento;

\echo
\echo '=== 2. PROCEDIMIENTO registrar_prestamo ==='
-- Caso valido: Sebastian (sin mora) pide 9780000000023-1 (disponible) -> CALL exitoso
CALL registrar_prestamo(:id_sebastian, :id_bib, :id_ej23);

SELECT p.id_prestamo, c.nombres AS lector, e.codigo, p.fecha_prestamo, p.fecha_limite, p.estado
FROM prestamo_con_estado p
JOIN cuenta c ON c.id_usuario = p.id_usuario_lector
JOIN ejemplar e ON e.id_ejemplar = p.id_ejemplar
WHERE e.codigo = '9780000000023-1';

\set ON_ERROR_STOP off
-- Caso invalido 2a: lector en mora (Juan David) -> ERROR
CALL registrar_prestamo(:id_juandavid, :id_bib, :id_ej24);
-- Caso invalido 2b: ejemplar ya prestado (9780000000023-1) -> ERROR
CALL registrar_prestamo(:id_mariana, :id_bib, :id_ej23);
-- Caso invalido 2c: usuario con rol lector intenta registrar prestamo -> ERROR
CALL registrar_prestamo(:id_mariana, :id_santiago, :id_ej24);
\set ON_ERROR_STOP on

\echo
\echo '=== 3. TRIGGER prestamo_validar_trg (INSERT DIRECTO) ==='
-- Caso valido: INSERT directo sobre ejemplar disponible (revertido con ROLLBACK)
BEGIN;
INSERT INTO prestamo (id_usuario_lector, id_usuario_registra, id_ejemplar, fecha_prestamo, fecha_limite)
VALUES (:id_mariana, :id_bib, :id_ej24, CURRENT_DATE, CURRENT_DATE + 14);
ROLLBACK;

\set ON_ERROR_STOP off
-- Caso invalido 3a (regla pendiente Hito 3): ejemplar con prestamo abierto -> ERROR
INSERT INTO prestamo (id_usuario_lector, id_usuario_registra, id_ejemplar, fecha_prestamo, fecha_limite)
VALUES (:id_mariana, :id_bib, :id_ej23, CURRENT_DATE, CURRENT_DATE + 14);
-- Caso invalido 3b: fecha_limite anterior a fecha_prestamo -> ERROR
INSERT INTO prestamo (id_usuario_lector, id_usuario_registra, id_ejemplar, fecha_prestamo, fecha_limite)
VALUES (:id_mariana, :id_bib, :id_ej24, CURRENT_DATE, CURRENT_DATE - 1);
\set ON_ERROR_STOP on

\echo
\echo '=== 4. PROCEDIMIENTO registrar_devolucion Y CONDICION FISICA ==='
SELECT id_prestamo AS id_prest23 FROM prestamo_con_estado
WHERE id_ejemplar = :id_ej23 AND estado = 'en_uso' \gset

-- Caso valido 4a: devolver en buen estado ('bueno') -> prestamo 'devuelto' y disponible = true
CALL registrar_devolucion(:id_prest23, :id_bib, 'bueno');

SELECT codigo, estado, prestado, disponible
FROM ejemplar_con_disponibilidad WHERE codigo = '9780000000023-1';

\set ON_ERROR_STOP off
-- Caso invalido 4b: devolver dos veces el mismo prestamo -> ERROR
CALL registrar_devolucion(:id_prest23, :id_bib, 'bueno');
\set ON_ERROR_STOP on

-- Caso valido 4c: prestar 9780000000024-1 y devolverlo 'dañado' -> disponible = false
CALL registrar_prestamo(:id_mariana, :id_bib, :id_ej24);
SELECT id_prestamo AS id_prest24 FROM prestamo_con_estado
WHERE id_ejemplar = :id_ej24 AND estado = 'en_uso' \gset
CALL registrar_devolucion(:id_prest24, :id_bib, 'dañado');

SELECT codigo, estado, prestado, disponible
FROM ejemplar_con_disponibilidad WHERE codigo = '9780000000024-1';

\set ON_ERROR_STOP off
-- Caso invalido 4d: intentar prestar ejemplar 'dañado' por procedimiento e INSERT directo -> ERROR
CALL registrar_prestamo(:id_sebastian, :id_bib, :id_ej24);
INSERT INTO prestamo (id_usuario_lector, id_usuario_registra, id_ejemplar, fecha_prestamo, fecha_limite)
VALUES (:id_sebastian, :id_bib, :id_ej24, CURRENT_DATE, CURRENT_DATE + 14);
\set ON_ERROR_STOP on

\echo
\echo '=== 5. RESTAURACION DE DATOS BASE ==='
UPDATE ejemplar SET estado = 'bueno' WHERE codigo IN ('9780000000023-1', '9780000000024-1');
\i /scripts/datos-prueba.sql
