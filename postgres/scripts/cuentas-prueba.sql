-- cuentas-prueba.sql: cuentas de prueba del personal (Hito 5; las usa el login de la API)
--
-- Uso (desde la carpeta del proyecto, con el contenedor arriba):
--   docker compose exec postgres psql -U curso -d curso -f /scripts/cuentas-prueba.sql
--
-- Una copia identica vive en postgres/init/06_cuentas-prueba.sql para el arranque limpio.
-- Se puede correr varias veces: si la cuenta ya existe, no se toca (ON CONFLICT DO NOTHING).
--
-- Crea UNA cuenta de cada perfil del personal. Los lectores NO se crean aqui: salen de la carga
-- masiva del Hito 2 (usuario = documento, contrasena inicial = documento).
-- Las contrasenas son de DESARROLLO (documentadas en el README) y se guardan con hash bcrypt con
-- sal: crypt(clave, gen_salt('bf', 10)) de pgcrypto. Nunca en texto plano. La API las verifica
-- con bcryptjs (los hashes $2a$ de pgcrypto son compatibles).
--
--   usuario   perfil          contrasena
--   jorge     administrador   biblioteca2026
--   marta     bibliotecario   biblioteca2026
--   lucia     auditor         biblioteca2026

\set ON_ERROR_STOP on
SET search_path TO biblioteca, public;

-- El administrador inicial no tiene creador (alguien tiene que ser el primero).
INSERT INTO cuenta (id_rol, id_usuario_creador, usuario, documento, contrasena,
                    nombres, apellidos, correo, telefono)
SELECT r.id_rol, NULL, 'jorge', '8000000001', crypt('biblioteca2026', gen_salt('bf', 10)),
       'Jorge', 'Administrador', 'jorge.admin@correo-ejemplo.edu.co', '3000000001'
FROM   rol r
WHERE  r.nombre = 'administrador'
ON CONFLICT DO NOTHING;

-- Las cuentas del personal las crea el administrador.
INSERT INTO cuenta (id_rol, id_usuario_creador, usuario, documento, contrasena,
                    nombres, apellidos, correo, telefono)
SELECT r.id_rol,
       (SELECT id_usuario FROM cuenta WHERE usuario = 'jorge'),
       v.usuario, v.documento, crypt('biblioteca2026', gen_salt('bf', 10)),
       v.nombres, v.apellidos, v.correo, v.telefono
FROM   (VALUES ('bibliotecario', 'marta', '8000000002', 'Marta', 'Bibliotecaria',
                'marta.biblio@correo-ejemplo.edu.co', '3000000002'),
               ('auditor',       'lucia', '8000000003', 'Lucia', 'Auditora',
                'lucia.auditora@correo-ejemplo.edu.co', '3000000003'))
       AS v(rol, usuario, documento, nombres, apellidos, correo, telefono)
JOIN   rol r ON r.nombre = v.rol
ON CONFLICT DO NOTHING;
