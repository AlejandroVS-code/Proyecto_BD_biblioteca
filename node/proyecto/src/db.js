// Conexión a PostgreSQL: un pool por perfil, cada uno con su propio rol.
//
// El contenedor "node" del entorno del curso trae PGUSER=curso, que es
// SUPERUSUARIO: sirve para administrar, no para que la aplicación se conecte.
// Por eso aquí se pasan usuario y contraseña explícitos a cada pool, y de las
// variables de entorno solo se toman el servidor, el puerto y la base.
//
// Los valores por defecto son los roles que crea roles.sql (05_roles.sql).
// Las contraseñas están aquí solo porque es un proyecto de curso: en un
// servidor real vienen de variables de entorno y no se versionan.
import pg from 'pg';

// Tipos de PostgreSQL que el driver convierte de una forma poco cómoda para JSON:
//  - date (1082): llega como un Date de JavaScript, a la medianoche de la zona
//    horaria del servidor, y al pasarlo a JSON se corre de día
//    ("2026-11-30T05:00:00.000Z"). Se deja como el texto 'AAAA-MM-DD'.
//  - timestamp sin zona (1114): igual; se deja como texto ISO sin zona.
//  - bigint (20): es lo que devuelve count(*), y el driver lo entrega como texto
//    ("3"). Aquí solo hay conteos pequeños, así que se convierte a número.
pg.types.setTypeParser(1082, (valor) => valor);
pg.types.setTypeParser(1114, (valor) => valor.replace(' ', 'T'));
pg.types.setTypeParser(20, (valor) => Number(valor));

const comun = {
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE ?? 'curso',
  max: 5,
  // Todo lo de la API vive en el esquema "biblioteca"
  options: '-c search_path=biblioteca',
};

function pool(perfil, usuario, clave) {
  const p = new pg.Pool({
    ...comun,
    user: process.env[`DB_USUARIO_${perfil}`] ?? usuario,
    password: process.env[`DB_CLAVE_${perfil}`] ?? clave,
  });
  // Un error en una conexión ociosa no debe tumbar el servidor
  p.on('error', (err) => console.error(`[pool ${perfil}]`, err.message));
  return p;
}

// La clave de cada pool es el nombre del rol de la tabla "rol" (excepto
// "autenticador", que solo sirve para el login): así auth.js elige el pool
// con el perfil que devuelve cuenta_para_login.
export const pools = {
  autenticador:  pool('AUTENTICADOR',  'biblio_autenticador',  'autenticador2026'),
  lector:        pool('LECTOR',        'biblio_lector',        'lector2026'),
  bibliotecario: pool('BIBLIOTECARIO', 'biblio_bibliotecario', 'bibliotecario2026'),
  administrador: pool('ADMINISTRADOR', 'biblio_administrador', 'administrador2026'),
  auditor:       pool('AUDITOR',       'biblio_auditor',       'auditor2026'),
};

// Ejecuta varias consultas como UNA sola transacción con el rol del pool dado:
// si algo falla (o se lanza un error), se deshace todo con ROLLBACK.
// "trabajo" recibe el cliente (conexión) y debe usarlo en vez del pool.
export async function enTransaccion(pool, trabajo) {
  const cliente = await pool.connect();
  let conexionRota = false;
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (err) {
    try {
      await cliente.query('ROLLBACK');
    } catch {
      conexionRota = true;   // si ni el ROLLBACK funciona, esa conexión se descarta
    }
    throw err;
  } finally {
    cliente.release(conexionRota);
  }
}

// Al arrancar: comprobar que cada rol entra y que ninguno es superusuario
export async function verificarConexiones() {
  for (const [perfil, p] of Object.entries(pools)) {
    let fila;
    try {
      const { rows } = await p.query(
        'SELECT current_user AS rol, rolsuper FROM pg_roles WHERE rolname = current_user');
      fila = rows[0];
    } catch (err) {
      throw new Error(`No se pudo conectar el perfil ${perfil}: ${err.message}. ` +
                      '¿Se corrió roles.sql (05_roles.sql)?');
    }
    if (fila.rolsuper) {
      throw new Error(`El perfil ${perfil} se conecta como ${fila.rol}, que es superusuario`);
    }
    console.log(`  ${perfil.padEnd(13)} → rol ${fila.rol}`);
  }
}
