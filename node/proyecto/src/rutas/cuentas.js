// Recurso /cuentas: cuentas de BIBLIOTECARIO, gestionadas por el administrador.
//
// El administrador no toca la tabla cuenta: lee la vista cuenta_bibliotecario (ni
// lectores, ni auditores, sin contraseña) y escribe con los procedimientos
// crear_cuenta_bibliotecario, editar_cuenta_bibliotecario y
// cambiar_estado_cuenta_bibliotecario. La contraseña se guarda con hash bcrypt: el
// hash lo calcula esta API (bcryptjs) y la base solo comprueba que lo parezca.
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { cerrarSesionesDe, requiere } from '../auth.js';
import { ErrorHttp, textos, entero } from '../validar.js';

export const rutasCuentas = Router();

const CUENTA = `id_usuario, usuario, documento, nombres, apellidos, correo, telefono,
                fecha_creacion, activa, id_usuario_creador`;

async function leerCuenta(db, id) {
  const { rows } = await db.query(`SELECT ${CUENTA} FROM cuenta_bibliotecario WHERE id_usuario = $1`, [id]);
  if (rows.length === 0) throw new ErrorHttp(404, 'No existe una cuenta de bibliotecario con ese id');
  return rows[0];
}

/**
 * @openapi
 * /cuentas:
 *   get:
 *     tags: [Cuentas]
 *     summary: Listar las cuentas de bibliotecario
 *     description: Solo administrador.
 *     responses:
 *       200:
 *         description: Lista de cuentas
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Cuenta' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasCuentas.get('/cuentas', requiere('administrador'), async (req, res) => {
  const { rows } = await req.db.query(`SELECT ${CUENTA} FROM cuenta_bibliotecario ORDER BY id_usuario`);
  res.json(rows);
});

/**
 * @openapi
 * /cuentas/{id}:
 *   get:
 *     tags: [Cuentas]
 *     summary: Consultar una cuenta de bibliotecario
 *     description: Solo administrador.
 *     parameters:
 *       - $ref: '#/components/parameters/IdUsuario'
 *     responses:
 *       200:
 *         description: La cuenta
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasCuentas.get('/cuentas/:id', requiere('administrador'), async (req, res) => {
  res.json(await leerCuenta(req.db, entero(req.params.id, 'id')));
});

/**
 * @openapi
 * /cuentas:
 *   post:
 *     tags: [Cuentas]
 *     summary: Crear una cuenta de bibliotecario
 *     description: >
 *       Llama al procedimiento crear_cuenta_bibliotecario. La contraseña (mínimo 8 caracteres)
 *       se guarda con hash bcrypt. Solo administrador.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CuentaNueva' }
 *     responses:
 *       201:
 *         description: Cuenta creada
 *         headers:
 *           Location: { schema: { type: string }, description: URL de la cuenta creada }
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCuentas.post('/cuentas', requiere('administrador'), async (req, res) => {
  const { usuario, documento, nombres, apellidos, correo, telefono } =
    textos(req.body, 'usuario', 'documento', 'nombres', 'apellidos', 'correo', 'telefono');
  const { contrasena } = textos(req.body, 'contrasena');
  // bcrypt solo usa los primeros 72 bytes: más largo sería una falsa sensación de seguridad
  if (contrasena.length < 8 || Buffer.byteLength(contrasena) > 72) {
    throw new ErrorHttp(400, 'La contrasena debe tener entre 8 caracteres y 72 bytes');
  }
  const hash = await bcrypt.hash(contrasena, 10);
  await req.db.query(
    'CALL crear_cuenta_bibliotecario($1, $2, $3, $4, $5, $6, $7, $8)',
    [req.sesion.id_usuario, usuario, documento, hash, nombres, apellidos, correo, telefono]);
  const { rows: [{ id_usuario }] } = await req.db.query(
    'SELECT id_usuario FROM cuenta_bibliotecario WHERE usuario = $1', [usuario]);
  res.status(201).location(`/cuentas/${id_usuario}`).json(await leerCuenta(req.db, id_usuario));
});

/**
 * @openapi
 * /cuentas/{id}:
 *   put:
 *     tags: [Cuentas]
 *     summary: Modificar los datos de una cuenta de bibliotecario
 *     description: Reemplaza nombres, apellidos, correo y teléfono. Usuario y documento no cambian. Solo administrador.
 *     parameters:
 *       - $ref: '#/components/parameters/IdUsuario'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/DatosPersonales' }
 *     responses:
 *       200:
 *         description: Cuenta modificada
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCuentas.put('/cuentas/:id', requiere('administrador'), async (req, res) => {
  const id = entero(req.params.id, 'id');
  const { nombres, apellidos, correo, telefono } =
    textos(req.body, 'nombres', 'apellidos', 'correo', 'telefono');
  await req.db.query(
    'CALL editar_cuenta_bibliotecario($1, $2, $3, $4, $5, $6)',
    [req.sesion.id_usuario, id, nombres, apellidos, correo, telefono]);
  res.json(await leerCuenta(req.db, id));
});

/**
 * @openapi
 * /cuentas/{id}:
 *   patch:
 *     tags: [Cuentas]
 *     summary: Activar o desactivar una cuenta de bibliotecario
 *     description: >
 *       Una cuenta desactivada no puede iniciar sesión, y al desactivarla se cierran sus
 *       sesiones abiertas. Las cuentas no se borran. Solo administrador.
 *     parameters:
 *       - $ref: '#/components/parameters/IdUsuario'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [activa]
 *             properties:
 *               activa: { type: boolean }
 *     responses:
 *       200:
 *         description: Cuenta actualizada
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Cuenta' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasCuentas.patch('/cuentas/:id', requiere('administrador'), async (req, res) => {
  const id = entero(req.params.id, 'id');
  const activa = req.body?.activa;
  if (typeof activa !== 'boolean') throw new ErrorHttp(400, 'activa debe ser true o false');
  await req.db.query(
    'CALL cambiar_estado_cuenta_bibliotecario($1, $2, $3)', [req.sesion.id_usuario, id, activa]);
  if (!activa) cerrarSesionesDe((sesion) => sesion.id_usuario === id);
  res.json(await leerCuenta(req.db, id));
});
