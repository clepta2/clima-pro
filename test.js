import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './worker.js';
import {
  buscarMunicipio,
  listarMunicipios,
  truncarCoordenada,
  traduzirSimbolo,
  resetarCacheMemoria
} from './clima-engine.js';
import { MUNICIPIOS_DB } from './municipios-db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🧪 Iniciando Bateria de Testes do Clima Pro (100% Offline)...\n');

let pass = 0;
let fail = 0;

function assert(condition, message) {
  if (condition) {
    pass++;
    console.log(`  ✅ ${message}`);
  } else {
    fail++;
    console.error(`  ❌ FALHA: ${message}`);
    throw new Error(message);
  }
}

// ─── 1. INTEGRIDADE DA BASE DE 5.571 MUNICÍPIOS IBGE ───
console.log('--- 1. Integridade da Base Oficial de Municípios IBGE ---');
assert(MUNICIPIOS_DB.length === 5571, 'Base possui exatamente 5.571 municípios');

const curitiba = buscarMunicipio('4106902');
assert(curitiba.ok && curitiba.municipio.nome === 'Curitiba' && curitiba.municipio.uf === 'PR', 'Localiza Curitiba por código IBGE 4106902');

const noronha = buscarMunicipio('2605459');
assert(noronha.ok && noronha.municipio.nome === 'Fernando de Noronha' && noronha.municipio.uf === 'PE', 'Localiza Fernando de Noronha (2605459)');

// Validação de coordenadas brasileiras (lat: -35 a 6, lon: -75 a -28 considerando ilhas oceânicas como Noronha)
for (const [ibge, nome, uf, lat, lon] of MUNICIPIOS_DB) {
  if (lat < -35 || lat > 6 || lon < -75 || lon > -28) {
    throw new Error(`Coordenadas fora do Brasil para ${nome} (${ibge}): lat=${lat}, lon=${lon}`);
  }
}
assert(true, 'Todas as 5.571 coordenadas estão situadas no território brasileiro');

// ─── 2. BUSCA, DESAMBIGUAÇÃO E SUGESTÕES ───
console.log('\n--- 2. Mecanismo de Busca, Desambiguação e Sugestões ---');

// Busca por nome exato único
const sp = buscarMunicipio('São Paulo');
assert(sp.ok && sp.municipio.ibge === '3550308', 'Busca por nome com acento');

const spSemAcento = buscarMunicipio('sao paulo');
assert(spSemAcento.ok && spSemAcento.municipio.ibge === '3550308', 'Busca por nome minúsculo sem acento');

// Desambiguação de cidade homônima em estados diferentes
const bonitoAmbiguo = buscarMunicipio('Bonito');
assert(!bonitoAmbiguo.ok && bonitoAmbiguo.statusHttp === 300 && bonitoAmbiguo.candidatos.length > 1, 'Bonito sem UF retorna 300 com lista de candidatos');

const bonitoMs = buscarMunicipio('Bonito', 'MS');
assert(bonitoMs.ok && bonitoMs.municipio.uf === 'MS', 'Bonito desambiguado com ?uf=MS');

// Cidade inexistente nunca cai em São Paulo, e sugere prefixo
const inex = buscarMunicipio('Curi');
assert(!inex.ok && inex.sugestoes.length > 0 && inex.sugestoes.some(s => s.nome.startsWith('Curi')), 'Prefixo retorna sugestões (sem fallback silencioso para SP)');

// Listagem com filtro
const listaPr = listarMunicipios('Curi', 'PR', 5);
assert(listaPr.ok && listaPr.municipios.some(m => m.nome === 'Curitiba'), 'Listagem / autocomplete filtra por UF e termo');

// ─── 3. TRUNCAMENTO DE COORDENADAS (MAX 4 DECIMAIS MET) ───
console.log('\n--- 3. Truncamento Preciso de Coordenadas ---');
assert(truncarCoordenada(-23.55059) === -23.5505, 'Trunca latitude para 4 decimais');
assert(truncarCoordenada(-46.63339) === -46.6333, 'Trunca longitude para 4 decimais');

// ─── 4. DICIONÁRIO E TRADUÇÃO DE SÍMBOLOS ───
console.log('\n--- 4. Tradução dos Códigos Meteorológicos (legend.csv) ---');
assert(traduzirSimbolo('clearsky_day') === 'Céu Limpo', 'clearsky_day -> Céu Limpo');
assert(traduzirSimbolo('partlycloudy_night') === 'Parcialmente Nublado', 'partlycloudy_night -> Parcialmente Nublado');
assert(traduzirSimbolo('lightrainshowersandthunder_day') === 'Pancadas de Chuva Fraca com Trovoadas', 'Pancadas com trovoadas traduzidas');
assert(traduzirSimbolo('lightssnowshowersandthunder') === 'Pancadas de Neve Fraca com Trovoadas', 'Trata typo com duplo s');
assert(traduzirSimbolo('simbolo_inexistente_xyz') === null, 'Símbolo desconhecido retorna null (não inventa texto)');

// ─── 5. INTEGRAÇÃO MOCKADA COM MET NORWAY (TIMESERIES, AGORA, HORÁRIA, DIÁRIA) ───
console.log('\n--- 5. Processamento Meteorológico e Agregação Diária ---');
resetarCacheMemoria();

const MOCK_MET_JSON = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-49.2646, -25.4195, 934] },
  properties: {
    meta: {
      updated_at: '2026-11-17T18:00:00Z',
      units: { air_temperature: 'celsius', wind_speed: 'm/s' }
    },
    timeseries: [
      {
        time: '2026-11-17T18:00:00Z',
        data: {
          instant: { details: { air_temperature: 20.0, relative_humidity: 70, wind_speed: 5.0, air_pressure_at_sea_level: 1015 } },
          next_1_hours: { summary: { symbol_code: 'fair_day' }, details: { precipitation_amount: 0.0 } },
          next_6_hours: { summary: { symbol_code: 'partlycloudy_day' }, details: { precipitation_amount: 1.5 } }
        }
      },
      {
        time: '2026-11-17T19:00:00Z',
        data: {
          instant: { details: { air_temperature: 18.5, relative_humidity: 75, wind_speed: 4.0 } },
          next_1_hours: { summary: { symbol_code: 'rainshowers_day' }, details: { precipitation_amount: 2.0 } }
        }
      },
      // Ponto no dia 18 UTC, mas que às 01:00 UTC ainda é dia 17 em São Paulo (-3h = 22:00)
      {
        time: '2026-11-18T01:00:00Z',
        data: {
          instant: { details: { air_temperature: 16.0, relative_humidity: 85, wind_speed: 2.0 } },
          next_1_hours: { summary: { symbol_code: 'clearsky_night' }, details: { precipitation_amount: 0.0 } }
        }
      },
      // Ponto no dia 18 local (15:00 UTC = 12:00 SP)
      {
        time: '2026-11-18T15:00:00Z',
        data: {
          instant: { details: { air_temperature: 24.0, relative_humidity: 60, wind_speed: 3.0 } },
          next_6_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0.0 } }
        }
      }
    ]
  }
};

let chamadasFetch = 0;
const mockFetch = async (url, options = {}) => {
  chamadasFetch++;
  assert(options.headers?.['User-Agent']?.includes('ClimaPro'), 'User-Agent obrigatório enviado');
  const futuroExpires = new Date(Date.now() + 3600 * 1000).toUTCString();
  const passadoModified = new Date(Date.now() - 600 * 1000).toUTCString();
  return new Response(JSON.stringify(MOCK_MET_JSON), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Expires': futuroExpires,
      'Last-Modified': passadoModified
    }
  });
};

const resPrev = await worker.fetch(new Request('https://api.test/api/clima/cidade/Curitiba'), {}, {}, mockFetch);
assert(resPrev.status === 200, 'Consulta de Curitiba responde HTTP 200');
const dataPrev = await resPrev.json();

assert(dataPrev.municipio.nome === 'Curitiba' && dataPrev.municipio.uf === 'PR', 'Metadados corretos do município retornado');
assert(dataPrev.agora.temperaturaC === 20.0, 'Temperatura atual instantânea correta');
assert(dataPrev.agora.ventoKmh === 18.0, 'Vento convertido de 5.0 m/s para 18.0 km/h');
assert(dataPrev.atribuicao.includes('MET Norway'), 'Atribuição CC BY 4.0 presente na resposta');

// Agregação no fuso de Brasília (o ponto de 01:00Z do dia 18 pertence ao dia 17 em SP)
const dia17 = dataPrev.diaria.find(d => d.dia === '2026-11-17');
assert(dia17 && dia17.tempMinC === 16.0 && dia17.tempMaxC === 20.0, 'Ponto de 01:00 UTC foi computado no dia 17 de Brasília');
assert(dia17.chuvaPrevistaMm === 2.0, 'Chuva acumulada sem dupla contagem (0 + 2)');

// Cache: segunda consulta usa memória
const chamadasAntes = chamadasFetch;
await worker.fetch(new Request('https://api.test/api/clima/cidade/Curitiba'), {}, {}, mockFetch);
assert(chamadasFetch === chamadasAntes, 'Segunda consulta atendida pelo cache em memória');

// ─── 6. ÍCONES METEOROLÓGICOS SVG NATIVOS ───
console.log('\n--- 6. Renderização de Ícones Meteorológicos SVG ---');
const resIcone = await worker.fetch(new Request('https://api.test/api/clima/icone/partlycloudy_day.svg?tamanho=80'));
assert(resIcone.status === 200, 'Rota /api/clima/icone/partlycloudy_day.svg responde 200');
assert(resIcone.headers.get('Content-Type').includes('image/svg+xml'), 'Content-Type é image/svg+xml');
const svgTexto = await resIcone.text();
assert(svgTexto.includes('<svg') && svgTexto.includes('width="80"'), 'SVG gerado com dimensões corretas');

// ─── 7. AUDITORIA ESTÁTICA: ZERO DADOS INVENTADOS ───
console.log('\n--- 7. Auditoria de Código de Produção (Zero Mock ou Dados Fixos) ---');
const arquivosProducao = ['clima-engine.js', 'worker.js', 'clima-pro.js'];
const termosProibidos = [
  'CIDADES_CLIMA',
  'ALERTAS_DEFESA_CIVIL',
  'agroTelemetria',
  'janelaPulverizacao',
  'alertaInmet',
  '3550308\': {'
];

for (const arq of arquivosProducao) {
  const conteudo = fs.readFileSync(path.join(__dirname, arq), 'utf8');
  for (const t of termosProibidos) {
    if (conteudo.includes(t)) {
      throw new Error(`Termo proibido de dado simulado "${t}" encontrado em ${arq}`);
    }
  }
}
assert(true, 'Nenhum resquício de dados falsos, alertas ou agro inventados no código de produção');

console.log(`\n🎉 Todos os ${pass} testes do Clima Pro passaram com 100% de sucesso!`);