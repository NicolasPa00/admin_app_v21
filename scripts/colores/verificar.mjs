// Verificador de colores escritos a mano (rediseño 2026-12).
//
// Los colores viven en los tokens de src/styles/_theme.scss. Una pantalla que escribe `#5d5497` o
// `rgba(33, 33, 66, .3)` se queda atrás la próxima vez que cambie la marca, sin un solo error.
//
// Funciona como trinquete: `linea-base.json` guarda cuántos colores fijos tiene HOY cada archivo.
//   - Si un archivo tiene MÁS que su línea base (o es nuevo y tiene alguno) → falla.
//   - Si tiene menos → se anota la mejora en la línea base, para que no vuelva a subir.
// Uso:  npm run colores:verificar            (falla si algo empeoró)
//       npm run colores:verificar -- --resumen (solo imprime el conteo por archivo)
//
// Fuera del alcance a propósito: la landing (usa los --es-*, otro sistema) y los tokens mismos.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const archivoBase = fileURLToPath(new URL('./linea-base.json', import.meta.url));
const EXCLUIDOS = [
  'src/app/landing/',
  'src/styles/_theme.scss',
  'src/styles/tokens.css',
];

// #abc, #aabbcc, #aabbccdd — y rgb()/rgba()/hsl() con números (no `rgba(var(--x), .1)`).
const PATRON = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g;

function recorrer(dir, salida = []) {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) recorrer(ruta, salida);
    else if (/\.(scss|css)$/.test(nombre)) salida.push(ruta);
  }
  return salida;
}

function contar(texto) {
  // Los comentarios pueden citar colores (medidas de contraste, historia): no cuentan.
  const sinComentarios = texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  return (sinComentarios.match(PATRON) || []).length;
}

const actual = {};
for (const ruta of recorrer(join(raiz, 'src'))) {
  const rel = relative(raiz, ruta).split(sep).join('/');
  if (EXCLUIDOS.some((e) => rel.startsWith(e))) continue;
  const n = contar(readFileSync(ruta, 'utf8'));
  if (n > 0) actual[rel] = n;
}

const total = Object.values(actual).reduce((a, b) => a + b, 0);

if (process.argv.includes('--resumen')) {
  Object.entries(actual)
    .sort((a, b) => b[1] - a[1])
    .forEach(([f, n]) => console.log(String(n).padStart(4), f));
  console.log(`\n${total} colores escritos a mano en ${Object.keys(actual).length} archivos.`);
  process.exit(0);
}

if (!existsSync(archivoBase) || process.argv.includes('--iniciar')) {
  writeFileSync(archivoBase, JSON.stringify(actual, null, 2) + '\n');
  console.log(`Línea base creada: ${total} colores en ${Object.keys(actual).length} archivos.`);
  process.exit(0);
}

const base = JSON.parse(readFileSync(archivoBase, 'utf8'));
const peores = [];
let mejoro = false;
for (const [f, n] of Object.entries(actual)) {
  const antes = base[f] ?? 0;
  if (n > antes) peores.push(`  ${f}: ${antes} → ${n}`);
  else if (n < antes) { base[f] = n; mejoro = true; }
}
for (const f of Object.keys(base)) {
  if (!(f in actual)) { delete base[f]; mejoro = true; }
}

if (peores.length) {
  console.error('✗ Hay colores escritos a mano nuevos. Usa los tokens de src/styles/_theme.scss:\n');
  console.error(peores.join('\n'));
  process.exit(1);
}
if (mejoro) writeFileSync(archivoBase, JSON.stringify(base, null, 2) + '\n');
console.log(`✓ Colores: ${total} escritos a mano (ninguno nuevo)${mejoro ? '; línea base bajada' : ''}.`);
