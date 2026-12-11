// Recurso /lectores: gestión de lectores (bibliotecario).
//
// El bibliotecario NO toca la tabla cuenta (ahí está la contraseña, y ahí viven
// también las cuentas del personal): lee la vista "lectores" y escribe solo
// con los procedimientos crear_lector, editar_lector e inactivar_lector.
// Las reglas (formato del correo, teléfono, documento repetido...) las valida la base.
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { cerrarSesionesDe, requiere } from '../auth.js';
import { ErrorHttp, textos } from '../validar.js';

export const rutasLectores = Router();

// Columnas de la vista lectores que se muestran (constante del programa; no se
// expone el id interno de la cuenta: el lector se identifica por su documento)
const LECTOR = 'documento, nombres, apellidos, correo, telefono, fecha_creacion, activa, en_mora';

async function leerLector(db, documento) {
  const { rows } = await db.query(`SELECT ${LECTOR} FROM lectores WHERE documento = $1`, [documento]);
  if (rows.length === 0) throw new ErrorHttp(404, 'No existe un lector con ese documento');
  return rows[0];
}

/**
 * @openapi
 * /lectores:
 *   get:
 *     tags: [Lectores]
 *     summary: Listar lectores
 *     description: Lectores activos e inactivos, con su estado de mora. Solo bibliotecario.
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Texto a buscar en el documento, los nombres, los apellidos o el correo
 *         example: gomez
 *     responses:
 *       200:
 *         description: Lista de lectores
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Lector' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasLectores.get('/lectores', requiere('bibliotecario'), async (req, res) => {
  const q = req.query.q ?? '';
  if (typeof q !== 'string') throw new ErrorHttp(400, 'q debe ser un texto');
  const { rows } = await req.db.query(
    `SELECT ${LECTOR} FROM lectores
     WHERE  $1::text = ''
        OR  documento ILIKE '%' || $1 || '%'
        OR  nombres   ILIKE '%' || $1 || '%'
        OR  apellidos ILIKE '%' || $1 || '%'
        OR  correo    ILIKE '%' || $1 || '%'
     ORDER BY apellidos, nombres`,
    [q]);
  res.json(rows);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   get:
 *     tags: [Lectores]
 *     summary: Consultar un lector
 *     description: Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     responses:
 *       200:
 *         description: El lector
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.get('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  res.json(await leerLector(req.db, req.params.documento));
});

/**
 * @openapi
 * /lectores:
 *   post:
 *     tags: [Lectores]
 *     summary: Registrar un lector
 *     description: >
 *       Llama al procedimiento crear_lector. El usuario es el documento y la contraseña
 *       inicial también (igual que en la carga masiva); la API la guarda con hash bcrypt.
 *       Solo bibliotecario. Responde 422 si un dato viola una regla (correo o teléfono inválidos, documento mal formado).
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LectorNuevo' }
 *     responses:
 *       201:
 *         description: Lector creado
 *         headers:
 *           Location: { schema: { type: string }, description: URL del lector creado }
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasLectores.post('/lectores', requiere('bibliotecario'), async (req, res) => {
  const { documento, nombres, apellidos, correo, telefono } =
    textos(req.body, 'documento', 'nombres', 'apellidos', 'correo', 'telefono');
  // Contraseña inicial = documento. La base solo acepta contraseñas que lleguen ya con hash.
  const hash = await bcrypt.hash(documento, 10);
  await req.db.query(
    'CALL crear_lector($1, $2, $3, $4, $5, $6, $7)',
    [req.sesion.id_usuario, documento, hash, nombres, apellidos, correo, telefono]);
  const lector = await leerLector(req.db, documento);
  res.status(201).location(`/lectores/${lector.documento}`).json(lector);
});

/**
 * @openapi
 * /lectores/{documento}:
 *   put:
 *     tags: [Lectores]
 *     summary: Modificar los datos de un lector
 *     description: Reemplaza nombres, apellidos, correo y teléfono. El documento no cambia. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/DatosPersonales' }
 *     responses:
 *       200:
 *         description: Lector modificado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Lector' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasLectores.put('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  const { nombres, apellidos, correo, telefono } =
    textos(req.body, 'nombres', 'apellidos', 'correo', 'telefono');
  await req.db.query(
    'CALL editar_lector($1, $2, $3, $4, $5, $6)',
    [req.sesion.id_usuario, req.params.documento, nombres, apellidos, correo, telefono]);
  res.json(await leerLector(req.db, req.params.documento));
});

/**
 * @openapi
 * /lectores/{documento}:
 *   delete:
 *     tags: [Lectores]
 *     summary: Dar de baja un lector
 *     description: >
 *       No borra la cuenta: la inactiva, para conservar su historial de préstamos.
 *       Sus sesiones abiertas se cierran y ya no puede iniciar sesión. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Documento'
 *     responses:
 *       204: { description: Lector inactivado }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLectores.delete('/lectores/:documento', requiere('bibliotecario'), async (req, res) => {
  await req.db.query('CALL inactivar_lector($1, $2)', [req.sesion.id_usuario, req.params.documento]);
  // En la sesión el documento es el de la cuenta (el procedimiento ya recorta espacios)
  const documento = req.params.documento.trim();
  cerrarSesionesDe((sesion) => sesion.perfil === 'lector' && sesion.documento === documento);
  res.status(204).end();
});
