// Login y control de acceso por perfil.
//
// Sesión simple (el proyecto no exige JWT ni OAuth): al iniciar sesión se
// entrega un token al azar, que se guarda en memoria junto con el perfil y el
// id de la cuenta. El cliente lo manda en cada petición:
// "Authorization: Bearer <token>". Si el servidor se reinicia, las sesiones se
// pierden y hay que volver a entrar.
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { pools } from './db.js';
import { textos } from './validar.js';

// token → { id_usuario, usuario, perfil, documento }
const sesiones = new Map();

// Hash de una contraseña que nadie tiene. Cuando el usuario no existe se compara
// contra este, para que tardar lo mismo que con un usuario real y no delatar,
// por el tiempo de respuesta, qué usuarios existen.
const HASH_FALSO = bcrypt.hashSync('contrasena-que-no-pertenece-a-nadie', 10);

export const rutasAuth = Router();

/**
 * @openapi
 * /login:
 *   post:
 *     tags: [Sesión]
 *     summary: Iniciar sesión
 *     description: >
 *       Verifica usuario y contraseña contra el hash bcrypt guardado y devuelve un token.
 *       Los lectores entran con su documento como usuario (y como contraseña inicial).
 *       Una cuenta desactivada recibe el mismo 401 que un usuario inexistente.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [usuario, contrasena]
 *             properties:
 *               usuario: { type: string, example: marta }
 *               contrasena: { type: string, example: biblioteca2026 }
 *     responses:
 *       200:
 *         description: Sesión iniciada
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 token: { type: string }
 *                 perfil: { type: string, enum: [lector, bibliotecario, administrador, auditor] }
 *                 nombres: { type: string }
 *                 apellidos: { type: string }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 */
rutasAuth.post('/login', async (req, res) => {
  const { usuario, contrasena } = textos(req.body, 'usuario', 'contrasena');
  const { rows: [cuenta] } = await pools.autenticador.query(
    `SELECT id_usuario, contrasena, perfil, documento, nombres, apellidos
     FROM   cuenta_para_login($1)`, [usuario]);

  // Mismo mensaje si el usuario no existe, está desactivado o la contraseña no
  // coincide: así no se le dice a un atacante qué usuarios existen.
  const coincide = await bcrypt.compare(contrasena, cuenta?.contrasena ?? HASH_FALSO);
  if (!cuenta || !coincide) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }

  const token = randomUUID();
  sesiones.set(token, {
    id_usuario: cuenta.id_usuario, usuario, perfil: cuenta.perfil, documento: cuenta.documento,
  });
  res.json({ token, perfil: cuenta.perfil, nombres: cuenta.nombres, apellidos: cuenta.apellidos });
});

/**
 * @openapi
 * /logout:
 *   post:
 *     tags: [Sesión]
 *     summary: Cerrar sesión
 *     description: Invalida el token. Responde 204 aunque el token ya no existiera.
 *     responses:
 *       204: { description: Sesión cerrada }
 */
rutasAuth.post('/logout', (req, res) => {
  sesiones.delete(tokenDe(req));
  res.status(204).end();
});

function tokenDe(req) {
  const [tipo, token] = (req.get('Authorization') ?? '').split(' ');
  return tipo === 'Bearer' ? token : undefined;
}

// Cierra las sesiones abiertas que cumplan la condición. Se usa cuando se
// desactiva una cuenta: sin esto, su token seguiría sirviendo para consultar
// hasta que el servidor se reinicie.
export function cerrarSesionesDe(condicion) {
  for (const [token, sesion] of sesiones) {
    if (condicion(sesion)) sesiones.delete(token);
  }
}

// Middleware: deja pasar solo a los perfiles indicados, y deja en req.db el
// pool del perfil. Así cada consulta de la ruta corre con el rol de
// PostgreSQL de quien está conectado, y si la ruta se equivoca, la base dice
// "permission denied" (403) en vez de obedecer.
export function requiere(...perfiles) {
  return (req, res, next) => {
    const sesion = sesiones.get(tokenDe(req));
    if (!sesion) {
      return res.status(401).json({ error: 'Debe iniciar sesión' });
    }
    if (!perfiles.includes(sesion.perfil)) {
      return res.status(403).json({ error: `El perfil ${sesion.perfil} no puede hacer esta operación` });
    }
    req.sesion = sesion;
    req.db = pools[sesion.perfil];
    next();
  };
}
