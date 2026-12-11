// Recursos /prestamos (el mostrador, bibliotecario) y /mis-prestamos (el lector).
//
// Préstamos y devoluciones NO se registran con un INSERT desde aquí: se llama a
// los procedimientos registrar_prestamo y registrar_devolucion, que validan las
// reglas de negocio dentro de la base y son la única puerta a las tablas. Si una
// regla falla, el procedimiento lanza RAISE EXCEPTION y errores.js lo convierte
// en un 422 con el mensaje del procedimiento.
//
// Ambos procedimientos reciben el id de quien registra (p_id_registra) y solo
// validan que sea personal activo, no que sea quien hace la llamada: por eso la
// API pasa SIEMPRE el id de la sesión (req.sesion.id_usuario) y nunca uno que
// venga en el cuerpo de la petición.
import { Router } from 'express';
import { requiere } from '../auth.js';
import { enTransaccion } from '../db.js';
import { ErrorHttp, textos, entero } from '../validar.js';

export const rutasPrestamos = Router();

// Columnas de la vista prestamo_detalle (constante del programa)
const DETALLE = `id_prestamo, documento_lector, lector, isbn, titulo, codigo_ejemplar, id_ejemplar,
                 fecha_prestamo, fecha_limite, fecha_devolucion, estado, en_mora`;

/**
 * @openapi
 * /prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Listar préstamos
 *     description: Cada préstamo con su lector, su libro, su estado (en_uso o devuelto) y si está en mora. Solo bibliotecario.
 *     parameters:
 *       - in: query
 *         name: abiertos
 *         schema: { type: boolean }
 *         description: Si es true, solo los préstamos sin devolver
 *       - in: query
 *         name: documento
 *         schema: { type: string }
 *         description: Solo los préstamos de ese lector
 *         example: '1000000004'
 *     responses:
 *       200:
 *         description: Lista de préstamos
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasPrestamos.get('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const { abiertos, documento } = req.query;
  if (abiertos !== undefined && abiertos !== 'true' && abiertos !== 'false') {
    throw new ErrorHttp(400, 'abiertos debe ser true o false');
  }
  if (documento !== undefined && typeof documento !== 'string') {
    throw new ErrorHttp(400, 'documento debe ser un texto');
  }
  const { rows } = await req.db.query(
    `SELECT ${DETALLE}
     FROM   prestamo_detalle
     WHERE  (NOT $1::boolean OR estado = 'en_uso')
       AND  ($2::text IS NULL OR documento_lector = $2)
     ORDER BY id_prestamo`,
    [abiertos === 'true', documento ?? null]);
  res.json(rows);
});

/**
 * @openapi
 * /prestamos:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar un préstamo
 *     description: >
 *       Llama al procedimiento registrar_prestamo (plazo de 14 días). Solo bibliotecario.
 *       Responde 404 si el lector o el ejemplar no existen, y 422 si se viola una regla
 *       de negocio (lector en mora o inactivo, ejemplar prestado, dañado o perdido, libro inactivo).
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PrestamoNuevo' }
 *     responses:
 *       201:
 *         description: Préstamo registrado
 *         headers:
 *           Location: { schema: { type: string }, description: URL del préstamo creado }
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasPrestamos.post('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const { documento } = textos(req.body, 'documento');
  const idEjemplar = entero(req.body.id_ejemplar, 'id_ejemplar');

  const prestamo = await enTransaccion(req.db, async (c) => {
    // El procedimiento recibe el id de la cuenta del lector, no su documento
    const { rows: [lector] } = await c.query(
      'SELECT id_usuario FROM lectores WHERE documento = $1', [documento]);
    if (!lector) throw new ErrorHttp(404, 'No existe un lector con ese documento');
    // FOR UPDATE bloquea la fila de la copia hasta que termine esta transacción. Sin
    // esto, dos préstamos simultáneos de la misma copia pasan a la vez la validación del
    // procedimiento (cada uno no ve todavía el INSERT del otro) y los dos se crean.
    // Con el bloqueo, el segundo espera, y al ejecutar el procedimiento ya ve el préstamo
    // abierto del primero y responde 422.
    const { rowCount } = await c.query(
      'SELECT 1 FROM ejemplar WHERE id_ejemplar = $1 FOR UPDATE', [idEjemplar]);
    if (rowCount === 0) throw new ErrorHttp(404, 'No existe un ejemplar con ese id');

    await c.query('CALL registrar_prestamo($1, $2, $3)',
                  [lector.id_usuario, req.sesion.id_usuario, idEjemplar]);

    // El procedimiento no devuelve el id: el préstamo recién creado es el que
    // sigue abierto para ese ejemplar (la base no permite dos abiertos a la vez)
    const { rows } = await c.query(
      `SELECT ${DETALLE} FROM prestamo_detalle
       WHERE  id_ejemplar = $1 AND estado = 'en_uso'
       ORDER BY id_prestamo DESC LIMIT 1`,
      [idEjemplar]);
    return rows[0];
  });
  res.status(201).location(`/prestamos/${prestamo.id_prestamo}`).json(prestamo);
});

/**
 * @openapi
 * /prestamos/{id}/devolucion:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar la devolución de un préstamo
 *     description: >
 *       Llama al procedimiento registrar_devolucion. Si la copia vuelve dañada o perdida,
 *       su condición física cambia. Solo bibliotecario. Responde 422 si el préstamo ya
 *       fue devuelto o el estado de la copia no es válido.
 *     parameters:
 *       - $ref: '#/components/parameters/IdPrestamo'
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/DevolucionNueva' }
 *     responses:
 *       200:
 *         description: Devolución registrada; se devuelve el préstamo actualizado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Prestamo' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasPrestamos.post('/prestamos/:id/devolucion', requiere('bibliotecario'), async (req, res) => {
  const id = entero(req.params.id, 'id');
  const estado = req.body?.estado_ejemplar ?? 'bueno';
  if (typeof estado !== 'string') throw new ErrorHttp(400, 'estado_ejemplar debe ser un texto');

  const prestamo = await enTransaccion(req.db, async (c) => {
    const { rowCount } = await c.query('SELECT 1 FROM prestamo_detalle WHERE id_prestamo = $1', [id]);
    if (rowCount === 0) throw new ErrorHttp(404, 'No existe un préstamo con ese id');
    await c.query('CALL registrar_devolucion($1, $2, $3)', [id, req.sesion.id_usuario, estado]);
    const { rows } = await c.query(
      `SELECT ${DETALLE} FROM prestamo_detalle WHERE id_prestamo = $1`, [id]);
    return rows[0];
  });
  res.json(prestamo);
});

/**
 * @openapi
 * /mis-prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Historial de préstamos del lector
 *     description: >
 *       Llama a la función mis_prestamos con el id de la sesión (nunca uno que mande el cliente),
 *       así que cada lector ve solo los suyos. Solo lector.
 *     responses:
 *       200:
 *         description: Préstamos del lector que inició sesión, del más reciente al más antiguo
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/MiPrestamo' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasPrestamos.get('/mis-prestamos', requiere('lector'), async (req, res) => {
  const { rows } = await req.db.query(
    `SELECT id_prestamo, isbn, titulo, codigo_ejemplar, fecha_prestamo, fecha_limite,
            fecha_devolucion, estado, en_mora
     FROM   mis_prestamos($1)`,
    [req.sesion.id_usuario]);
  res.json(rows);
});
