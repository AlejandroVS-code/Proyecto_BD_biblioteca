// Recurso /libros: catálogo (lector y bibliotecario) y gestión (bibliotecario),
// más los ejemplares (copias físicas) de cada libro.
//
// Regla de oro de este archivo: los datos que llegan del cliente NUNCA se
// pegan dentro del texto del SQL. Van como parámetros ($1, $2, ...) en el
// segundo argumento de query(); el driver los envía aparte y PostgreSQL los
// trata siempre como valores, nunca como código.
import { Router } from 'express';
import { requiere } from '../auth.js';
import { enTransaccion } from '../db.js';
import { ErrorHttp, textos, textoOpcional, entero } from '../validar.js';

export const rutasLibros = Router();

// Columnas de la vista catalogo (constante del programa, no viene del cliente)
const CATALOGO = 'isbn, titulo, autor, editorial, anio_publicacion, categoria, ejemplares, disponibles';

// Devuelve el id de la categoría con ese nombre, creándola si no existe.
// El bibliotecario tiene INSERT y SELECT sobre categoria.
async function idCategoria(cliente, nombre) {
  await cliente.query(
    'INSERT INTO categoria (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING', [nombre]);
  const { rows: [{ id_categoria }] } = await cliente.query(
    'SELECT id_categoria FROM categoria WHERE nombre = $1', [nombre]);
  return id_categoria;
}

/**
 * @openapi
 * /libros:
 *   get:
 *     tags: [Libros]
 *     summary: Consultar el catálogo
 *     description: Libros activos con categoría, ejemplares y disponibilidad. Perfiles lector y bibliotecario.
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Texto a buscar en el título, el autor o la categoría
 *         example: borges
 *     responses:
 *       200:
 *         description: Lista de libros
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasLibros.get('/libros', requiere('lector', 'bibliotecario'), async (req, res) => {
  const q = req.query.q ?? '';
  if (typeof q !== 'string') throw new ErrorHttp(400, 'q debe ser un texto');
  const { rows } = await req.db.query(
    `SELECT ${CATALOGO} FROM catalogo
     WHERE  titulo ILIKE '%' || $1 || '%'
        OR  autor  ILIKE '%' || $1 || '%'
        OR  categoria ILIKE '%' || $1 || '%'
     ORDER BY titulo`,
    [q]);
  res.json(rows);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   get:
 *     tags: [Libros]
 *     summary: Consultar un libro
 *     description: Un libro activo del catálogo. Perfiles lector y bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       200:
 *         description: El libro
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.get('/libros/:isbn', requiere('lector', 'bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query(
    `SELECT ${CATALOGO} FROM catalogo WHERE isbn = $1`, [req.params.isbn]);
  if (rows.length === 0) {
    throw new ErrorHttp(404, 'No existe un libro activo con ese ISBN');
  }
  res.json(rows[0]);
});

/**
 * @openapi
 * /libros:
 *   post:
 *     tags: [Libros]
 *     summary: Registrar un libro
 *     description: >
 *       Solo bibliotecario. Crea el libro y sus copias (ejemplares) en una sola transacción;
 *       si la categoría no existe, también se crea. Si algo falla, no queda nada a medias.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LibroNuevo' }
 *     responses:
 *       201:
 *         description: Libro creado
 *         headers:
 *           Location: { schema: { type: string }, description: URL del libro creado }
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLibros.post('/libros', requiere('bibliotecario'), async (req, res) => {
  const { isbn, titulo, autor, categoria } = textos(req.body, 'isbn', 'titulo', 'autor', 'categoria');
  const anio = entero(req.body.anio_publicacion, 'anio_publicacion');
  const editorial = textoOpcional(req.body.editorial, 'editorial');
  const copias = req.body.ejemplares === undefined
    ? 1
    : entero(req.body.ejemplares, 'ejemplares', { min: 0, max: 100 });

  const libro = await enTransaccion(req.db, async (c) => {
    const idCat = await idCategoria(c, categoria);
    const { rows: [{ id_libro }] } = await c.query(
      `INSERT INTO libro (id_categoria, isbn, titulo, autor, editorial, anio_publicacion)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id_libro`,
      [idCat, isbn, titulo, autor, editorial, anio]);
    // Una fila por copia: código = isbn-número de copia, condición física inicial 'bueno'
    await c.query(
      `INSERT INTO ejemplar (id_libro, codigo, estado)
       SELECT $1::integer, $2::text || '-' || g.n::text, 'bueno'
       FROM   generate_series(1, $3::integer) AS g(n)`,
      [id_libro, isbn, copias]);
    const { rows } = await c.query(`SELECT ${CATALOGO} FROM catalogo WHERE isbn = $1`, [isbn]);
    return rows[0];
  });
  res.status(201).location(`/libros/${libro.isbn}`).json(libro);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   put:
 *     tags: [Libros]
 *     summary: Modificar un libro
 *     description: >
 *       Reemplaza título, autor, categoría, año y editorial de un libro activo
 *       (si no se envía editorial, queda vacía). No cambia el ISBN ni las copias. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LibroCambios' }
 *     responses:
 *       200:
 *         description: Libro modificado
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Libro' }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.put('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const { titulo, autor, categoria } = textos(req.body, 'titulo', 'autor', 'categoria');
  const anio = entero(req.body.anio_publicacion, 'anio_publicacion');
  const editorial = textoOpcional(req.body.editorial, 'editorial');

  const libro = await enTransaccion(req.db, async (c) => {
    const idCat = await idCategoria(c, categoria);
    const { rowCount } = await c.query(
      `UPDATE libro
       SET    id_categoria = $2, titulo = $3, autor = $4, editorial = $5, anio_publicacion = $6
       WHERE  isbn = $1 AND activo`,
      [req.params.isbn, idCat, titulo, autor, editorial, anio]);
    if (rowCount === 0) {
      // Al lanzar el error se deshace la transacción (también la categoría recién creada)
      throw new ErrorHttp(404, 'No existe un libro activo con ese ISBN');
    }
    const { rows } = await c.query(`SELECT ${CATALOGO} FROM catalogo WHERE isbn = $1`, [req.params.isbn]);
    return rows[0];
  });
  res.json(libro);
});

/**
 * @openapi
 * /libros/{isbn}:
 *   delete:
 *     tags: [Libros]
 *     summary: Dar de baja un libro
 *     description: >
 *       No borra la fila: la marca como inactiva, para conservar el historial
 *       de préstamos. El rol del bibliotecario ni siquiera tiene permiso DELETE
 *       sobre la tabla. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       204: { description: Libro dado de baja }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.delete('/libros/:isbn', requiere('bibliotecario'), async (req, res) => {
  const { rowCount } = await req.db.query(
    'UPDATE libro SET activo = false WHERE isbn = $1 AND activo', [req.params.isbn]);
  if (rowCount === 0) {
    throw new ErrorHttp(404, 'No existe un libro activo con ese ISBN');
  }
  res.status(204).end();
});

/**
 * @openapi
 * /libros/{isbn}/ejemplares:
 *   get:
 *     tags: [Libros]
 *     summary: Listar las copias de un libro
 *     description: >
 *       Cada copia con su condición física y si está disponible (en buen estado y sin préstamo abierto).
 *       Sirve para conseguir el id_ejemplar que pide POST /prestamos. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     responses:
 *       200:
 *         description: Copias del libro
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/Ejemplar' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.get('/libros/:isbn/ejemplares', requiere('bibliotecario'), async (req, res) => {
  const { rowCount } = await req.db.query('SELECT 1 FROM libro WHERE isbn = $1', [req.params.isbn]);
  if (rowCount === 0) throw new ErrorHttp(404, 'No existe un libro con ese ISBN');
  const { rows } = await req.db.query(
    `SELECT v.id_ejemplar, v.codigo, v.estado, v.prestado, v.disponible
     FROM   ejemplar_con_disponibilidad v
     JOIN   libro l ON l.id_libro = v.id_libro
     WHERE  l.isbn = $1
     ORDER BY v.id_ejemplar`,
    [req.params.isbn]);
  res.json(rows);
});

/**
 * @openapi
 * /libros/{isbn}/ejemplares:
 *   post:
 *     tags: [Libros]
 *     summary: Agregar copias a un libro
 *     description: >
 *       Crea copias nuevas (estado bueno) de un libro activo, continuando la numeración del
 *       código (isbn-5, isbn-6...). Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/Isbn'
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cantidad: { type: integer, minimum: 1, maximum: 100, default: 1 }
 *     responses:
 *       201:
 *         description: Copias creadas
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id_ejemplar: { type: integer }
 *                   codigo: { type: string }
 *                   estado: { type: string, enum: [bueno, dañado, perdido] }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
rutasLibros.post('/libros/:isbn/ejemplares', requiere('bibliotecario'), async (req, res) => {
  const cantidad = req.body?.cantidad === undefined
    ? 1
    : entero(req.body.cantidad, 'cantidad', { min: 1, max: 100 });

  const copias = await enTransaccion(req.db, async (c) => {
    const { rows: [libro] } = await c.query(
      'SELECT id_libro FROM libro WHERE isbn = $1 AND activo', [req.params.isbn]);
    if (!libro) throw new ErrorHttp(404, 'No existe un libro activo con ese ISBN');
    // La numeración sigue a la copia con el número más alto (códigos terminados en -N)
    const { rows } = await c.query(
      `WITH ultimo AS (
         SELECT coalesce(max((regexp_match(codigo, '-([0-9]+)$'))[1]::integer), 0) AS n
         FROM   ejemplar
         WHERE  id_libro = $1)
       INSERT INTO ejemplar (id_libro, codigo, estado)
       SELECT $1::integer, $2::text || '-' || (ultimo.n + g.i)::text, 'bueno'
       FROM   ultimo CROSS JOIN generate_series(1, $3::integer) AS g(i)
       RETURNING id_ejemplar, codigo, estado`,
      [libro.id_libro, req.params.isbn, cantidad]);
    return rows;
  });
  res.status(201).location(`/libros/${req.params.isbn}/ejemplares`).json(copias);
});

/**
 * @openapi
 * /ejemplares/{id}:
 *   patch:
 *     tags: [Libros]
 *     summary: Cambiar la condición física de una copia
 *     description: Solo el estado (bueno, dañado o perdido); es lo único que el rol del bibliotecario puede modificar de un ejemplar. Solo bibliotecario.
 *     parameters:
 *       - $ref: '#/components/parameters/IdEjemplar'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [estado]
 *             properties:
 *               estado: { type: string, enum: [bueno, dañado, perdido] }
 *     responses:
 *       200:
 *         description: Copia modificada
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id_ejemplar: { type: integer }
 *                 codigo: { type: string }
 *                 estado: { type: string, enum: [bueno, dañado, perdido] }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
rutasLibros.patch('/ejemplares/:id', requiere('bibliotecario'), async (req, res) => {
  const id = entero(req.params.id, 'id');
  const { estado } = textos(req.body, 'estado');
  // Un estado distinto de bueno/dañado/perdido lo rechaza el CHECK de la tabla (400)
  const { rows } = await req.db.query(
    `UPDATE ejemplar SET estado = $2 WHERE id_ejemplar = $1
     RETURNING id_ejemplar, codigo, estado`,
    [id, estado]);
  if (rows.length === 0) throw new ErrorHttp(404, 'No existe un ejemplar con ese id');
  res.json(rows[0]);
});
