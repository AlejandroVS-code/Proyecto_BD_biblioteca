// Documentación OpenAPI 3: swagger-jsdoc arma el documento a partir de esta
// definición general y de los comentarios @openapi de cada ruta. Scalar
// (en app.js) lo muestra como una página interactiva en /docs.
import swaggerJSDoc from 'swagger-jsdoc';
import { fileURLToPath } from 'node:url';

const archivos = [
  fileURLToPath(new URL('./auth.js', import.meta.url)),
  fileURLToPath(new URL('./rutas/*.js', import.meta.url)),
];

function respuesta(descripcion) {
  return {
    description: descripcion,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
  };
}

const estadoEjemplar = { type: 'string', enum: ['bueno', 'dañado', 'perdido'] };

export const especificacion = swaggerJSDoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'API de la biblioteca (proyecto integrador de Bases de Datos)',
      version: '1.0.0',
      description:
        'API REST del Hito 5 sobre el esquema `biblioteca`. Cada petición corre con el rol de ' +
        'PostgreSQL del perfil de quien inició sesión. Para probar: `POST /login` con ' +
        'usuario `marta` (bibliotecario), `jorge` (administrador) o `lucia` (auditor), ' +
        'contraseña `biblioteca2026`; los lectores entran con su documento como usuario y ' +
        'contraseña inicial. Copiar el token y usarlo como Bearer en las demás peticiones.',
    },
    servers: [{ url: '/' }],
    security: [{ token: [] }],
    components: {
      securitySchemes: {
        token: { type: 'http', scheme: 'bearer' },
      },
      parameters: {
        Isbn: {
          in: 'path', name: 'isbn', required: true,
          schema: { type: 'string', pattern: '^[0-9]{13}$' }, example: '9780000000001',
        },
        Documento: {
          in: 'path', name: 'documento', required: true,
          schema: { type: 'string' }, example: '1000000001',
        },
        IdPrestamo: {
          in: 'path', name: 'id', required: true, description: 'Id del préstamo',
          schema: { type: 'integer' }, example: 1,
        },
        IdEjemplar: {
          in: 'path', name: 'id', required: true, description: 'Id del ejemplar (copia)',
          schema: { type: 'integer' }, example: 1,
        },
        IdUsuario: {
          in: 'path', name: 'id', required: true, description: 'Id de la cuenta',
          schema: { type: 'integer' }, example: 2,
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: { error: { type: 'string' }, detalle: { type: 'string' } },
        },
        Libro: {
          type: 'object',
          properties: {
            isbn: { type: 'string', example: '9780000000001' },
            titulo: { type: 'string', example: 'Don Quijote de la Mancha' },
            autor: { type: 'string', example: 'Miguel de Cervantes' },
            editorial: { type: 'string', nullable: true },
            anio_publicacion: { type: 'integer', example: 1605 },
            categoria: { type: 'string', example: 'Novela' },
            ejemplares: { type: 'integer', description: 'Copias que tiene el libro', example: 4 },
            disponibles: { type: 'integer', description: 'Copias que se pueden prestar hoy', example: 1 },
          },
        },
        LibroNuevo: {
          type: 'object',
          required: ['isbn', 'titulo', 'autor', 'categoria', 'anio_publicacion'],
          properties: {
            isbn: { type: 'string', description: '13 dígitos', example: '9780000000999' },
            titulo: { type: 'string', example: 'La vorágine' },
            autor: { type: 'string', example: 'José Eustasio Rivera' },
            categoria: { type: 'string', description: 'Si no existe, se crea', example: 'Novela' },
            anio_publicacion: { type: 'integer', example: 1924 },
            editorial: { type: 'string', nullable: true },
            ejemplares: { type: 'integer', minimum: 0, maximum: 100, default: 1, description: 'Copias que se crean con el libro' },
          },
        },
        LibroCambios: {
          type: 'object',
          required: ['titulo', 'autor', 'categoria', 'anio_publicacion'],
          properties: {
            titulo: { type: 'string' },
            autor: { type: 'string' },
            categoria: { type: 'string', description: 'Si no existe, se crea' },
            anio_publicacion: { type: 'integer' },
            editorial: { type: 'string', nullable: true },
          },
        },
        Ejemplar: {
          type: 'object',
          properties: {
            id_ejemplar: { type: 'integer', example: 1 },
            codigo: { type: 'string', example: '9780000000001-1' },
            estado: { ...estadoEjemplar, description: 'Condición física de la copia' },
            prestado: { type: 'boolean', description: 'Tiene un préstamo abierto' },
            disponible: { type: 'boolean', description: 'En buen estado y sin préstamo abierto' },
          },
        },
        Lector: {
          type: 'object',
          properties: {
            documento: { type: 'string', example: '1000000001' },
            nombres: { type: 'string', example: 'Mariana' },
            apellidos: { type: 'string', example: 'Gómez Ruiz' },
            correo: { type: 'string', example: 'mariana@correo-ejemplo.edu.co' },
            telefono: { type: 'string', example: '3001000001' },
            fecha_creacion: { type: 'string', example: '2026-12-01T10:30:00.123456' },
            activa: { type: 'boolean' },
            en_mora: { type: 'boolean', description: 'Tiene un préstamo abierto vencido' },
          },
        },
        DatosPersonales: {
          type: 'object',
          required: ['nombres', 'apellidos', 'correo', 'telefono'],
          properties: {
            nombres: { type: 'string', example: 'Laura' },
            apellidos: { type: 'string', example: 'Ríos Castaño' },
            correo: { type: 'string', example: 'laura.rios@correo-ejemplo.edu.co' },
            telefono: { type: 'string', description: '7 a 10 dígitos', example: '3001000007' },
          },
        },
        LectorNuevo: {
          type: 'object',
          required: ['documento', 'nombres', 'apellidos', 'correo', 'telefono'],
          properties: {
            documento: { type: 'string', description: '6 a 15 dígitos; también es el usuario y la contraseña inicial', example: '1000000099' },
            nombres: { type: 'string', example: 'Laura' },
            apellidos: { type: 'string', example: 'Ríos Castaño' },
            correo: { type: 'string', example: 'laura.rios@correo-ejemplo.edu.co' },
            telefono: { type: 'string', description: '7 a 10 dígitos', example: '3001000099' },
          },
        },
        Prestamo: {
          type: 'object',
          properties: {
            id_prestamo: { type: 'integer' },
            documento_lector: { type: 'string' },
            lector: { type: 'string', example: 'Mariana Gómez Ruiz' },
            isbn: { type: 'string' },
            titulo: { type: 'string' },
            codigo_ejemplar: { type: 'string' },
            id_ejemplar: { type: 'integer' },
            fecha_prestamo: { type: 'string', format: 'date' },
            fecha_limite: { type: 'string', format: 'date' },
            fecha_devolucion: { type: 'string', format: 'date', nullable: true },
            estado: { type: 'string', enum: ['en_uso', 'devuelto'] },
            en_mora: { type: 'boolean', description: 'Sin devolver y con la fecha límite ya vencida' },
          },
        },
        PrestamoNuevo: {
          type: 'object',
          required: ['documento', 'id_ejemplar'],
          properties: {
            documento: { type: 'string', description: 'Documento del lector', example: '1000000001' },
            id_ejemplar: { type: 'integer', description: 'Se consulta en GET /libros/{isbn}/ejemplares', example: 5 },
          },
        },
        DevolucionNueva: {
          type: 'object',
          properties: {
            estado_ejemplar: { ...estadoEjemplar, default: 'bueno', description: 'Cómo regresa la copia' },
          },
        },
        MiPrestamo: {
          type: 'object',
          properties: {
            id_prestamo: { type: 'integer' },
            isbn: { type: 'string' },
            titulo: { type: 'string' },
            codigo_ejemplar: { type: 'string' },
            fecha_prestamo: { type: 'string', format: 'date' },
            fecha_limite: { type: 'string', format: 'date' },
            fecha_devolucion: { type: 'string', format: 'date', nullable: true },
            estado: { type: 'string', enum: ['en_uso', 'devuelto'] },
            en_mora: { type: 'boolean' },
          },
        },
        Cuenta: {
          type: 'object',
          properties: {
            id_usuario: { type: 'integer' },
            usuario: { type: 'string', example: 'marta' },
            documento: { type: 'string' },
            nombres: { type: 'string' },
            apellidos: { type: 'string' },
            correo: { type: 'string' },
            telefono: { type: 'string' },
            fecha_creacion: { type: 'string', example: '2026-12-01T10:30:00.123456' },
            activa: { type: 'boolean' },
            id_usuario_creador: { type: 'integer', nullable: true },
          },
        },
        CuentaNueva: {
          type: 'object',
          required: ['usuario', 'documento', 'contrasena', 'nombres', 'apellidos', 'correo', 'telefono'],
          properties: {
            usuario: { type: 'string', example: 'pedro' },
            documento: { type: 'string', description: '6 a 15 dígitos', example: '8000000010' },
            contrasena: { type: 'string', minLength: 8, example: 'biblioteca2026' },
            nombres: { type: 'string', example: 'Pedro' },
            apellidos: { type: 'string', example: 'Bibliotecario' },
            correo: { type: 'string', example: 'pedro.biblio@correo-ejemplo.edu.co' },
            telefono: { type: 'string', description: '7 a 10 dígitos', example: '3000000010' },
          },
        },
        ReporteTopLibros: {
          type: 'object',
          description: 'Reporte top-libros',
          properties: { titulo: { type: 'string' }, prestamos: { type: 'integer' } },
        },
        ReporteLectoresQueMasLeen: {
          type: 'object',
          description: 'Reporte lectores-que-mas-leen',
          properties: { nombres: { type: 'string' }, apellidos: { type: 'string' }, devueltos: { type: 'integer' } },
        },
        ReporteMorosos: {
          type: 'object',
          description: 'Reporte morosos',
          properties: { documento: { type: 'string' }, nombres: { type: 'string' }, apellidos: { type: 'string' } },
        },
        ReporteAvisosMora: {
          type: 'object',
          description: 'Reporte avisos-mora',
          properties: {
            lector: { type: 'string' },
            correo: { type: 'string' },
            telefono: { type: 'string' },
            titulo: { type: 'string' },
            fecha_limite: { type: 'string', format: 'date' },
            dias_mora: { type: 'integer' },
          },
        },
      },
      responses: {
        Invalido: respuesta('Datos inválidos: falta un campo, tiene el tipo equivocado o no cumple una regla de la tabla (400)'),
        NoAutenticado: respuesta('Falta iniciar sesión o las credenciales no son válidas (401)'),
        Prohibido: respuesta('El perfil no puede hacer esta operación (403)'),
        NoEncontrado: respuesta('No existe (404)'),
        Conflicto: respuesta('Choca con datos existentes: clave repetida o en uso (409)'),
        ReglaNegocio: respuesta('Viola una regla de negocio de la base de datos (422)'),
      },
    },
  },
  apis: archivos,
});
