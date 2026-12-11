// Validación de la FORMA de lo que llega del cliente (¿viene el campo? ¿es texto,
// es un entero?). Las reglas de NEGOCIO (formato del correo, mora, disponibilidad...)
// no se repiten aquí: las valida la base y errores.js traduce su respuesta.
//
// Una petición con la forma equivocada responde 400 antes de llegar a la base.

// Error con el código HTTP que debe recibir el cliente. Las rutas lo lanzan con
// "throw" y manejarError (errores.js) lo convierte en la respuesta JSON.
export class ErrorHttp extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const MAXIMO_INTEGER = 2147483647;   // el tipo integer de PostgreSQL

// Exige que cada campo sea un texto no vacío; devuelve los valores sin espacios sobrantes.
export function textos(cuerpo, ...campos) {
  const salida = {};
  const malos = [];
  for (const campo of campos) {
    const valor = cuerpo?.[campo];
    if (typeof valor !== 'string' || valor.trim() === '') malos.push(campo);
    else salida[campo] = valor.trim();
  }
  if (malos.length > 0) {
    throw new ErrorHttp(400, `Faltan o no son un texto no vacío: ${malos.join(', ')}`);
  }
  return salida;
}

// Texto opcional: si no viene (o viene vacío) devuelve null; si viene y no es texto, 400.
export function textoOpcional(valor, campo) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw new ErrorHttp(400, `${campo} debe ser un texto`);
  return valor.trim() === '' ? null : valor.trim();
}

// Entero que llega como número JSON o como texto de dígitos (un parámetro de la URL).
export function entero(valor, campo, { min = 1, max = MAXIMO_INTEGER } = {}) {
  let n = NaN;
  if (typeof valor === 'number') n = valor;
  else if (typeof valor === 'string' && /^-?[0-9]{1,10}$/.test(valor)) n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ErrorHttp(400, `${campo} debe ser un número entero entre ${min} y ${max}`);
  }
  return n;
}
