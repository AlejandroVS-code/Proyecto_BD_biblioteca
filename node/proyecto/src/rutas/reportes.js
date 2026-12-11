// Recurso /reportes: los cuatro reportes del Hito 2, ya guardados como vistas en la
// base. El auditor solo tiene SELECT sobre esas vistas (ninguna tabla).
import { Router } from 'express';
import { requiere } from '../auth.js';
import { ErrorHttp } from '../validar.js';

export const rutasReportes = Router();

// Lista cerrada de reportes: el nombre que llega en la URL se busca aquí y NUNCA
// se pega en el SQL. (Map y no un objeto: un objeto tendría también claves heredadas
// como "constructor" o "__proto__".)
const reportes = new Map([
  ['top-libros', {
    descripcion: 'Los 20 libros más prestados (con empates en el puesto 20)',
    sql: 'SELECT titulo, prestamos FROM top_libros',
  }],
  ['lectores-que-mas-leen', {
    descripcion: 'El o los lectores con más préstamos devueltos',
    sql: 'SELECT nombres, apellidos, devueltos FROM lectores_que_mas_leen',
  }],
  ['morosos', {
    descripcion: 'Lectores con al menos un préstamo en mora (una fila por lector)',
    sql: 'SELECT documento, nombres, apellidos FROM morosos',
  }],
  ['avisos-mora', {
    descripcion: 'Préstamos en mora: la lista de notificación (lector, contacto, libro, días de mora)',
    sql: 'SELECT lector, correo, telefono, titulo, fecha_limite, dias_mora FROM avisos_mora',
  }],
]);

/**
 * @openapi
 * /reportes:
 *   get:
 *     tags: [Reportes]
 *     summary: Listar los reportes disponibles
 *     description: Solo auditor.
 *     responses:
 *       200:
 *         description: Nombre y descripción de cada reporte
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   nombre: { type: string, example: top-libros }
 *                   descripcion: { type: string }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasReportes.get('/reportes', requiere('auditor'), (req, res) => {
  res.json([...reportes].map(([nombre, { descripcion }]) => ({ nombre, descripcion })));
});

/**
 * @openapi
 * /reportes/{nombre}:
 *   get:
 *     tags: [Reportes]
 *     summary: Consultar un reporte
 *     description: >
 *       top-libros, lectores-que-mas-leen, morosos o avisos-mora. Solo auditor.
 *       Las columnas dependen del reporte (ver los ejemplos de cada uno en la lista de esquemas).
 *     parameters:
 *       - in: path
 *         name: nombre
 *         required: true
 *         schema: { type: string, enum: [top-libros, lectores-que-mas-leen, morosos, avisos-mora] }
 *     responses:
 *       200:
 *         description: Filas del reporte
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 oneOf:
 *                   - $ref: '#/components/schemas/ReporteTopLibros'
 *                   - $ref: '#/components/schemas/ReporteLectoresQueMasLeen'
 *                   - $ref: '#/components/schemas/ReporteMorosos'
 *                   - $ref: '#/components/schemas/ReporteAvisosMora'
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasReportes.get('/reportes/:nombre', requiere('auditor'), async (req, res) => {
  const reporte = reportes.get(req.params.nombre);
  if (!reporte) {
    throw new ErrorHttp(404, `No existe ese reporte. Disponibles: ${[...reportes.keys()].join(', ')}`);
  }
  const { rows } = await req.db.query(reporte.sql);
  res.json(rows);
});
