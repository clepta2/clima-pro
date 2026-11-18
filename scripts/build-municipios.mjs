/**
 * build-municipios.mjs — gera municipios-db.js (executar UMA vez, manualmente).
 *
 * Fontes:
 *  - Nomes, UF e códigos: IBGE, API de localidades
 *    https://servicodados.ibge.gov.br/api/v1/localidades/municipios
 *  - Coordenadas: base local municipios_geo.js (ponto de referência do município na base da Ponte).
 *
 * Uso: node scripts\build-municipios.mjs
 * Se o download falhar ou o cruzamento não fechar, o script ABORTA sem gravar nada (nada é inventado).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL_IBGE = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios';
const SAIDA = path.join(RAIZ, 'municipios-db.js');
const ESPERADO = 5571;

function abortar(msg) {
  console.error(`ERRO: ${msg}`);
  process.exit(1);
}

const { GEO_MUNICIPIOS_IBGE } = await import(pathToFileURL(path.join(RAIZ, 'municipios_geo.js')).href);

let itens;
try {
  const resp = await fetch(URL_IBGE, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
  if (!resp.ok) abortar(`IBGE respondeu HTTP ${resp.status}.`);
  itens = await resp.json();
} catch (e) {
  abortar(`falha ao baixar a lista do IBGE: ${e.message}`);
}

if (!Array.isArray(itens) || itens.length !== ESPERADO) abortar(`IBGE devolveu ${Array.isArray(itens) ? itens.length : 'formato inesperado'} itens (esperado ${ESPERADO}).`);

const linhas = [];
const vistos = new Set();
for (const m of itens) {
  const ibge = String(m?.id ?? '');
  const nome = m?.nome;
  const uf = m?.microrregiao?.mesorregiao?.UF?.sigla ?? m?.['regiao-imediata']?.['regiao-intermediaria']?.UF?.sigla;
  if (!/^\d{7}$/.test(ibge) || typeof nome !== 'string' || !nome || typeof uf !== 'string' || uf.length !== 2) abortar(`item IBGE inválido: ${JSON.stringify(m).slice(0, 200)}`);
  if (vistos.has(ibge)) abortar(`código IBGE duplicado: ${ibge}`);
  vistos.add(ibge);
  const geo = GEO_MUNICIPIOS_IBGE[ibge];
  if (!geo || !Number.isFinite(geo[0]) || !Number.isFinite(geo[1])) abortar(`sem coordenadas na base local para ${ibge} (${nome}).`);
  linhas.push([ibge, nome, uf, geo[0], geo[1]]);
}

const faltantes = Object.keys(GEO_MUNICIPIOS_IBGE).filter(k => !vistos.has(k));
if (faltantes.length) abortar(`base local tem ${faltantes.length} códigos que o IBGE não listou (ex.: ${faltantes.slice(0, 3).join(', ')}).`);

linhas.sort((a, b) => (a[0] < b[0] ? -1 : 1));

const geradoEm = new Date().toISOString();
const corpo = linhas.map(l => `  ${JSON.stringify(l)}`).join(',\n');
const conteudo = `/**
 * municipios-db.js — ARQUIVO GERADO por scripts/build-municipios.mjs. Não edite à mão.
 *
 * Gerado em: ${geradoEm}
 * Nomes, UF e códigos: IBGE, API de localidades (${URL_IBGE}).
 * Coordenadas: ponto de referência do município na base local da Ponte (municipios_geo.js).
 * Formato de cada linha: [ibge, nome, uf, latitude, longitude]
 */
export const MUNICIPIOS_DB_GERADO_EM = '${geradoEm}';
export const MUNICIPIOS_DB_FONTE = 'IBGE localidades (nomes, UF, códigos) + coordenadas da base local da Ponte (municipios_geo.js)';
export const MUNICIPIOS_DB = [
${corpo}
];
`;
fs.writeFileSync(SAIDA, conteudo, 'utf8');
console.log(`OK: ${linhas.length} municípios gravados em ${SAIDA} (${geradoEm}).`);
