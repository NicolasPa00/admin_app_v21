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
//
// Segunda comprobación (identidad Magma, 2026-12-10): la PALETA VIEJA del panel (violeta #5d5497,
// azul noche #212142, lavanda #f4f3f8 y sus derivados) no debe quedar en ningún .scss/.css/.ts/
// .html del panel, ni siquiera dentro de un `color-mix()` o de un estilo en línea de una gráfica.
// También es un trinquete (`paleta-vieja.json`): mientras las tandas 3b–3d terminan, cada archivo
// solo puede bajar. Cuando llegue a cero, el archivo desaparece de la lista y ya no puede volver.
// Los comentarios no cuentan (citan la historia).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const archivoBase = fileURLToPath(new URL('./linea-base.json', import.meta.url));
const archivoVieja = fileURLToPath(new URL('./paleta-vieja.json', import.meta.url));
const EXCLUIDOS = [
  'src/app/landing/',
  'src/styles/_theme.scss',
  'src/styles/tokens.css',
];

// #abc, #aabbcc, #aabbccdd — y rgb()/rgba()/hsl() con números (no `rgba(var(--x), .1)`).
const PATRON = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g;

// La paleta del panel ANTES de Magma (violeta, azul noche, lavandas y sus rgb). Sin distinguir
// mayúsculas. Los rgb se buscan por sus tres números, con o sin espacios.
const PALETA_VIEJA = new RegExp(
  [
    '#5d5497', '#4b4482', '#847bb4', '#212142', '#f4f3f8', '#efedf6', '#dedaea', '#cbc4de',
    '#4f4c68', '#6c6987', '#cdc9e6', '#a9a2d0', '#5b5874', '#c9c4f0',
    'rgba?\\(\\s*93\\s*,\\s*84\\s*,\\s*151', 'rgba?\\(\\s*33\\s*,\\s*33\\s*,\\s*66',
    'rgba?\\(\\s*132\\s*,\\s*123\\s*,\\s*180',
  ].join('|'),
  'gi',
);

function recorrer(dir, salida = [], extensiones = /\.(scss|css)$/) {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) recorrer(ruta, salida, extensiones);
    else if (extensiones.test(nombre)) salida.push(ruta);
  }
  return salida;
}

function sinComentarios(texto) {
  return texto
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function contar(texto, patron = PATRON) {
  // Los comentarios pueden citar colores (medidas de contraste, historia): no cuentan.
  return (sinComentarios(texto).match(patron) || []).length;
}

// Conteo de la paleta vieja en todo el panel (también .ts y .html: gráficas y estilos en línea).
const vieja = {};
for (const ruta of recorrer(join(raiz, 'src'), [], /\.(scss|css|ts|html)$/)) {
  const rel = relative(raiz, ruta).split(sep).join('/');
  if (EXCLUIDOS.some((e) => rel.startsWith(e)) || rel.endsWith('.spec.ts')) continue;
  const n = contar(readFileSync(ruta, 'utf8'), PALETA_VIEJA);
  if (n > 0) vieja[rel] = n;
}
const totalVieja = Object.values(vieja).reduce((a, b) => a + b, 0);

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
  console.log(`\nPaleta vieja (violeta / azul noche / lavanda), antes de Magma:`);
  Object.entries(vieja)
    .sort((a, b) => b[1] - a[1])
    .forEach(([f, n]) => console.log(String(n).padStart(4), f));
  console.log(`${totalVieja} restos de la paleta vieja en ${Object.keys(vieja).length} archivos.`);
  process.exit(0);
}

if (!existsSync(archivoBase) || process.argv.includes('--iniciar')) {
  writeFileSync(archivoBase, JSON.stringify(actual, null, 2) + '\n');
  writeFileSync(archivoVieja, JSON.stringify(vieja, null, 2) + '\n');
  console.log(`Línea base creada: ${total} colores en ${Object.keys(actual).length} archivos.`);
  process.exit(0);
}

// Trinquete de la paleta vieja: un archivo nuevo con ella, o uno que suba, falla.
// Sin archivo todavía: el estado de hoy es el punto de partida.
const baseVieja = existsSync(archivoVieja)
  ? JSON.parse(readFileSync(archivoVieja, 'utf8'))
  : { ...vieja };
const peoresVieja = [];
let mejoroVieja = false;
for (const [f, n] of Object.entries(vieja)) {
  const antes = baseVieja[f] ?? 0;
  if (n > antes) peoresVieja.push(`  ${f}: ${antes} → ${n}`);
  else if (n < antes) { baseVieja[f] = n; mejoroVieja = true; }
}
for (const f of Object.keys(baseVieja)) {
  if (!(f in vieja)) { delete baseVieja[f]; mejoroVieja = true; }
}
if (!existsSync(archivoVieja)) writeFileSync(archivoVieja, JSON.stringify(baseVieja, null, 2) + '\n');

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

if (peores.length || peoresVieja.length) {
  if (peores.length) {
    console.error('✗ Hay colores escritos a mano nuevos. Usa los tokens de src/styles/_theme.scss:\n');
    console.error(peores.join('\n'));
  }
  if (peoresVieja.length) {
    console.error('\n✗ Volvió la paleta vieja (violeta / azul noche / lavanda). Usa los tokens Magma:\n');
    console.error(peoresVieja.join('\n'));
  }
  process.exit(1);
}
if (mejoro) writeFileSync(archivoBase, JSON.stringify(base, null, 2) + '\n');
if (mejoroVieja) writeFileSync(archivoVieja, JSON.stringify(baseVieja, null, 2) + '\n');
console.log(`✓ Colores: ${total} escritos a mano (ninguno nuevo)${mejoro ? '; línea base bajada' : ''}.`);
console.log(
  totalVieja
    ? `· Paleta vieja: ${totalVieja} restos en ${Object.keys(vieja).length} archivos (solo pueden bajar).`
    : '✓ Paleta vieja: ningún resto en el panel.',
);
