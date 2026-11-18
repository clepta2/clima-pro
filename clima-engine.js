/**
 * clima-engine.js — Motor Oficial de Meteorologia e Previsão do Tempo Pro
 * Integração com MET Norway Locationforecast 2.0 (CC BY 4.0) e 5.571 municípios IBGE.
 *
 * @license MIT
 * @see https://github.com/clepta2/clima-pro
 */

import { MUNICIPIOS_DB, MUNICIPIOS_DB_GERADO_EM } from './municipios-db.js';

export { MUNICIPIOS_DB_GERADO_EM };

export const USER_AGENT_MET_PADRAO = 'ClimaPro/2.0 (github.com/clepta2/clima-pro; suporte@ponte.ozpro.com.br)';

export const ATRIBUICAO_MET = {
  fonte: 'MET Norway Locationforecast 2.0',
  url: 'https://api.met.no',
  licenca: 'Creative Commons Attribution 4.0 International (CC BY 4.0) / NLOD 2.0',
  atribuicao: 'Dados: MET Norway (https://api.met.no) — CC BY 4.0',
  alteradoPor: 'Clima Pro (conversão de unidades para km/h, agregação diária no fuso de Brasília e tradução dos símbolos)'
};

// ─── 1. ÍNDICE DE MUNICÍPIOS IBGE ───
const porIbge = new Map();
const porNomeNorm = new Map(); // nome_normalizado -> array de municipios
const listaMunicipiosBusca = [];

const normalizar = s => String(s ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim();

for (const [ibge, nome, uf, lat, lon] of MUNICIPIOS_DB) {
  const item = { ibge, nome, uf, lat, lon };
  porIbge.set(ibge, item);
  listaMunicipiosBusca.push(item);

  const chaveNome = normalizar(nome);
  if (!porNomeNorm.has(chaveNome)) porNomeNorm.set(chaveNome, []);
  porNomeNorm.get(chaveNome).push(item);
}

export function buscarMunicipio(termo, ufFiltro) {
  const q = String(termo || '').trim();
  if (!q) return { ok: false, erro: 'PARAMETRO_OBRIGATORIO', mensagem: 'Informe o código IBGE ou nome do município.' };

  // 1. Busca direta por código IBGE de 7 dígitos
  if (/^\d{7}$/.test(q)) {
    const mun = porIbge.get(q);
    if (mun) return { ok: true, municipio: mun };
    return { ok: false, erro: 'MUNICIPIO_NAO_ENCONTRADO', mensagem: `Código IBGE "${q}" não encontrado.` };
  }

  const qNorm = normalizar(q);
  const ufUpper = ufFiltro ? String(ufFiltro).trim().toUpperCase() : null;

  // 2. Busca exata por nome
  const exatos = porNomeNorm.get(qNorm);
  if (exatos && exatos.length > 0) {
    if (ufUpper) {
      const match = exatos.find(m => m.uf === ufUpper);
      if (match) return { ok: true, municipio: match };
      return {
        ok: false,
        erro: 'MUNICIPIO_NAO_ENCONTRADO',
        mensagem: `Município "${q}" não localizado na UF "${ufUpper}".`,
        candidatos: exatos.map(m => ({ ibge: m.ibge, nome: m.nome, uf: m.uf }))
      };
    }
    if (exatos.length === 1) {
      return { ok: true, municipio: exatos[0] };
    }
    // Múltiplos com o mesmo nome em estados diferentes (ex: Bonito, Cruzeiro, Planaltina)
    return {
      ok: false,
      statusHttp: 300,
      erro: 'NOME_AMBIGUO',
      mensagem: `O nome "${q}" corresponde a múltiplos municípios em estados diferentes. Especifique a UF (ex: ?uf=MS).`,
      candidatos: exatos.map(m => ({ ibge: m.ibge, nome: m.nome, uf: m.uf }))
    };
  }

  // 3. Sugestões por prefixo
  const sugestoes = listaMunicipiosBusca
    .filter(m => (!ufUpper || m.uf === ufUpper) && normalizar(m.nome).startsWith(qNorm))
    .slice(0, 5)
    .map(m => ({ ibge: m.ibge, nome: m.nome, uf: m.uf }));

  return {
    ok: false,
    erro: 'MUNICIPIO_NAO_ENCONTRADO',
    mensagem: `Nenhum município localizado para "${termo}".`,
    sugestoes
  };
}

export function listarMunicipios(qFiltro = '', ufFiltro = '', limite = 20) {
  const qNorm = normalizar(qFiltro);
  const ufUpper = ufFiltro ? String(ufFiltro).trim().toUpperCase() : null;
  const lim = Math.max(1, Math.min(50, Number(limite) || 20));

  let res = listaMunicipiosBusca;
  if (ufUpper) res = res.filter(m => m.uf === ufUpper);
  if (qNorm) res = res.filter(m => normalizar(m.nome).includes(qNorm) || m.ibge.startsWith(qNorm));

  return {
    ok: true,
    total: res.length,
    municipios: res.slice(0, lim).map(m => ({
      ibge: m.ibge,
      nome: m.nome,
      uf: m.uf,
      latitude: m.lat,
      longitude: m.lon
    }))
  };
}

// ─── 2. DICIONÁRIO DE SÍMBOLOS MET NORWAY (LEGENDA OFICIAL) ───
const SIMBOLOS_PT = {
  clearsky: 'Céu Limpo',
  fair: 'Tempo Bom / Poucas Nuvens',
  partlycloudy: 'Parcialmente Nublado',
  cloudy: 'Nublado',
  lightrainshowers: 'Pancadas de Chuva Fraca',
  rainshowers: 'Pancadas de Chuva',
  heavyrainshowers: 'Pancadas de Chuva Forte',
  lightrainshowersandthunder: 'Pancadas de Chuva Fraca com Trovoadas',
  rainshowersandthunder: 'Pancadas de Chuva com Trovoadas',
  heavyrainshowersandthunder: 'Pancadas de Chuva Forte com Trovoadas',
  lightsleetshowers: 'Pancadas de Chuva com Granizo Fraco',
  sleetshowers: 'Pancadas de Chuva com Granizo',
  heavysleetshowers: 'Pancadas de Chuva com Granizo Forte',
  lightssleetshowersandthunder: 'Pancadas de Granizo Fraco com Trovoadas',
  lightsleetshowersandthunder: 'Pancadas de Granizo Fraco com Trovoadas',
  sleetshowersandthunder: 'Pancadas de Granizo com Trovoadas',
  heavysleetshowersandthunder: 'Pancadas de Granizo Forte com Trovoadas',
  lightsnowshowers: 'Pancadas de Neve Fraca',
  snowshowers: 'Pancadas de Neve',
  heavysnowshowers: 'Pancadas de Neve Forte',
  lightssnowshowersandthunder: 'Pancadas de Neve Fraca com Trovoadas',
  lightsnowshowersandthunder: 'Pancadas de Neve Fraca com Trovoadas',
  snowshowersandthunder: 'Pancadas de Neve com Trovoadas',
  heavysnowshowersandthunder: 'Pancadas de Neve Forte com Trovoadas',
  lightrain: 'Chuva Fraca',
  rain: 'Chuva',
  heavyrain: 'Chuva Forte',
  lightrainandthunder: 'Chuva Fraca com Trovoadas',
  rainandthunder: 'Chuva com Trovoadas',
  heavyrainandthunder: 'Chuva Forte com Trovoadas',
  lightsleet: 'Chuva Congelada Fraca',
  sleet: 'Chuva Congelada / Granizo',
  heavysleet: 'Granizo Forte',
  lightsleetandthunder: 'Chuva Congelada Fraca com Trovoadas',
  sleetandthunder: 'Chuva Congelada com Trovoadas',
  heavysleetandthunder: 'Granizo Forte com Trovoadas',
  lightsnow: 'Neve Fraca',
  snow: 'Neve',
  heavysnow: 'Neve Forte',
  lightsnowandthunder: 'Neve Fraca com Trovoadas',
  snowandthunder: 'Neve com Trovoadas',
  heavysnowandthunder: 'Neve Forte com Trovoadas',
  fog: 'Neblina / Nevoeiro'
};

export function traduzirSimbolo(simboloCompleto) {
  if (!simboloCompleto || typeof simboloCompleto !== 'string') return null;
  // Remove variantes _day, _night, _polartwilight
  const base = simboloCompleto.replace(/_(day|night|polartwilight)$/i, '').trim().toLowerCase();
  return SIMBOLOS_PT[base] || null;
}

export function renderizarIconeClimaSvg(simboloCompleto, tamanho = 64) {
  const sym = String(simboloCompleto || 'clearsky').toLowerCase();
  const isNight = sym.includes('night');
  const base = sym.replace(/_(day|night|polartwilight)$/i, '');
  const px = Math.max(24, Math.min(512, Number(tamanho) || 64));

  // Elementos vetoriais componentes
  const sol = '<circle cx="32" cy="32" r="14" fill="#f59e0b"/><g stroke="#f59e0b" stroke-width="3" stroke-linecap="round"><line x1="32" y1="6" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="58"/><line x1="6" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="58" y2="32"/><line x1="13.6" y1="13.6" x2="17.8" y2="17.8"/><line x1="46.2" y1="46.2" x2="50.4" y2="50.4"/><line x1="13.6" y1="50.4" x2="17.8" y2="46.2"/><line x1="46.2" y1="17.8" x2="50.4" y2="13.6"/></g>';
  const lua = '<path d="M38 14c-8.8 0-16 7.2-16 16 0 5.4 2.7 10.2 6.8 13.1-6.9-1.2-12.2-7.2-12.2-14.5C16.6 20.3 23.3 13.6 31.6 13.6c2.2 0 4.3.5 6.4 1.4z" fill="#94a3b8"/>';
  const nuvem = '<path d="M46 42H18a10 10 0 0 1-1.3-19.9 14 14 0 0 1 27.2-3.8A11 11 0 0 1 46 42z" fill="#cbd5e1" opacity="0.95"/>';
  const nuvemEscura = '<path d="M46 42H18a10 10 0 0 1-1.3-19.9 14 14 0 0 1 27.2-3.8A11 11 0 0 1 46 42z" fill="#64748b"/>';
  const chuvaGotas = '<g stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"><line x1="22" y1="46" x2="20" y2="52"/><line x1="32" y1="46" x2="30" y2="52"/><line x1="42" y1="46" x2="40" y2="52"/></g>';
  const raio = '<polygon points="30,42 24,51 29,51 27,58 35,48 30,48" fill="#fbbf24"/>';
  const neblina = '<g stroke="#94a3b8" stroke-width="3" stroke-linecap="round"><line x1="16" y1="28" x2="48" y2="28"/><line x1="12" y1="36" x2="52" y2="36"/><line x1="18" y1="44" x2="46" y2="44"/></g>';
  const neveFlocos = '<g fill="#e0f2fe"><circle cx="22" cy="49" r="2"/><circle cx="32" cy="49" r="2"/><circle cx="42" cy="49" r="2"/></g>';

  let conteudo = sol;
  if (base === 'clearsky') {
    conteudo = isNight ? lua : sol;
  } else if (base === 'fair' || base === 'partlycloudy') {
    conteudo = `<g transform="translate(6,-4) scale(0.7)">${isNight ? lua : sol}</g>${nuvem}`;
  } else if (base === 'cloudy') {
    conteudo = `${nuvemEscura}`;
  } else if (base.includes('thunder')) {
    conteudo = `${nuvemEscura}${raio}`;
  } else if (base.includes('snow')) {
    conteudo = `${nuvem}${neveFlocos}`;
  } else if (base.includes('sleet')) {
    conteudo = `${nuvem}${chuvaGotas}${neveFlocos}`;
  } else if (base.includes('rain')) {
    conteudo = `${nuvemEscura}${chuvaGotas}`;
  } else if (base === 'fog') {
    conteudo = `${neblina}`;
  } else {
    conteudo = isNight ? lua : sol;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${px}" height="${px}" role="img" aria-label="${simboloCompleto}">${conteudo}</svg>`;
}

// ─── 3. CACHE E CONSUMO DO MET NORWAY LOCATIONFORECAST ───
const cacheMemoria = new Map();
const voosAtivos = new Map();
const MAX_CACHE_ENTRADAS = 500;

export function truncarCoordenada(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n * 10000) / 10000;
}

export async function consultarPrevisaoMet(latInput, lonInput, env = {}, ctx = {}, fetchImpl) {
  const lat = truncarCoordenada(latInput);
  const lon = truncarCoordenada(lonInput);

  if (lat === null || Math.abs(lat) > 90 || lon === null || Math.abs(lon) > 180) {
    return { ok: false, statusHttp: 400, erro: 'COORDENADAS_INVALIDAS', mensagem: 'Latitude (-90 a 90) ou Longitude (-180 a 180) inválidas.' };
  }

  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  const cacheKey = `clima_${latStr}_${lonStr}`;
  const agora = Date.now();

  const userAgent = env.MET_USER_AGENT || USER_AGENT_MET_PADRAO;
  const f = fetchImpl || globalThis.fetch;

  // Verifica cache em memória
  const cacheItem = cacheMemoria.get(cacheKey);
  if (cacheItem && agora < cacheItem.expiraEmMs) {
    return { ok: true, ...cacheItem.dados, desatualizado: false, idadeSegundos: Math.floor((agora - cacheItem.buscadoEmMs) / 1000) };
  }

  // Deduplicação (single-flight)
  if (voosAtivos.has(cacheKey)) {
    return voosAtivos.get(cacheKey);
  }

  const promessaVoo = (async () => {
    try {
      const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${latStr}&lon=${lonStr}`;
      const headers = {
        'User-Agent': userAgent,
        'Accept': 'application/json'
      };

      if (cacheItem?.lastModified) {
        headers['If-Modified-Since'] = cacheItem.lastModified;
      }

      let resp;
      try {
        resp = await f(url, { headers, signal: AbortSignal.timeout(8000) });
      } catch (err) {
        if (cacheItem) {
          return {
            ok: true,
            ...cacheItem.dados,
            desatualizado: true,
            idadeSegundos: Math.floor((agora - cacheItem.buscadoEmMs) / 1000),
            aviso: 'Fonte externa temporariamente inacessível; exibindo dados em cache.'
          };
        }
        return { ok: false, statusHttp: 503, erro: 'FONTE_INDISPONIVEL', mensagem: 'Serviço meteorológico externo inacessível.', detalhe: err.message };
      }

      // Revalidação com 304 Not Modified
      if (resp.status === 304 && cacheItem) {
        const novoExpira = parsearExpiresHeader(resp.headers?.get?.('Expires')) || (Date.now() + 1800 * 1000);
        cacheItem.expiraEmMs = novoExpira;
        return { ok: true, ...cacheItem.dados, desatualizado: false, idadeSegundos: Math.floor((Date.now() - cacheItem.buscadoEmMs) / 1000) };
      }

      if (resp.status === 429 || resp.status === 403 || resp.status >= 500) {
        if (cacheItem) {
          return {
            ok: true,
            ...cacheItem.dados,
            desatualizado: true,
            idadeSegundos: Math.floor((Date.now() - cacheItem.buscadoEmMs) / 1000),
            aviso: `Fonte externa respondeu HTTP ${resp.status}; exibindo dados em cache.`
          };
        }
        return { ok: false, statusHttp: 503, erro: 'FONTE_INDISPONIVEL', mensagem: `Serviço meteorológico externo respondeu HTTP ${resp.status}.` };
      }

      if (!resp.ok) {
        return { ok: false, statusHttp: resp.status, erro: 'ERRO_FONTE', mensagem: `Resposta inesperada HTTP ${resp.status} do MET Norway.` };
      }

      let json;
      try {
        json = await resp.json();
      } catch {
        if (cacheItem) return { ok: true, ...cacheItem.dados, desatualizado: true };
        return { ok: false, statusHttp: 503, erro: 'RESPOSTA_INVALIDA', mensagem: 'Falha ao processar resposta JSON do MET Norway.' };
      }

      const formatado = processarMetJson(json, lat, lon);
      const expiresHeader = resp.headers?.get?.('Expires');
      const lastModifiedHeader = resp.headers?.get?.('Last-Modified');
      const expiraEmMs = parsearExpiresHeader(expiresHeader) || (Date.now() + 1800 * 1000);

      const novaEntrada = {
        dados: formatado,
        expiraEmMs,
        buscadoEmMs: Date.now(),
        lastModified: lastModifiedHeader || null
      };

      if (cacheMemoria.size >= MAX_CACHE_ENTRADAS) {
        const primeiraChave = cacheMemoria.keys().next().value;
        cacheMemoria.delete(primeiraChave);
      }
      cacheMemoria.set(cacheKey, novaEntrada);

      return { ok: true, ...formatado, desatualizado: false, idadeSegundos: 0 };
    } finally {
      voosAtivos.delete(cacheKey);
    }
  })();

  voosAtivos.set(cacheKey, promessaVoo);
  return promessaVoo;
}

function parsearExpiresHeader(header) {
  if (!header) return null;
  const d = Date.parse(header);
  return Number.isFinite(d) ? d : null;
}

// ─── 4. PROCESSAMENTO DO JSON MET: AGORA, HORÁRIA E DIÁRIA ───
function processarMetJson(metJson, lat, lon) {
  const timeseries = metJson?.properties?.timeseries;
  if (!Array.isArray(timeseries) || timeseries.length === 0) {
    throw new Error('Timeseries vazia no JSON do MET Norway.');
  }

  const atualizadoEm = metJson?.properties?.meta?.updated_at || new Date().toISOString();

  // Ponto atual (agora)
  const p0 = timeseries[0];
  const d0 = p0?.data?.instant?.details || {};
  const s0 = p0?.data?.next_1_hours?.summary?.symbol_code || p0?.data?.next_6_hours?.summary?.symbol_code || null;
  const chuva0 = p0?.data?.next_1_hours?.details?.precipitation_amount ?? null;

  const ventoMps = Number(d0.wind_speed);
  const ventoKmh = Number.isFinite(ventoMps) ? Math.round(ventoMps * 3.6 * 10) / 10 : null;

  const agora = {
    horarioIso: p0.time,
    temperaturaC: d0.air_temperature ?? null,
    umidadePct: d0.relative_humidity ?? null,
    ventoKmh,
    direcaoVentoGraus: d0.wind_from_direction ?? null,
    nuvensPct: d0.cloud_area_fraction ?? null,
    pressaoHpa: d0.air_pressure_at_sea_level ?? null,
    simbolo: s0,
    descricao: traduzirSimbolo(s0),
    precipitacaoProximaHoraMm: chuva0
  };

  // Horária: primeiras 48 horas (quando disponível em 1h)
  const horaria = [];
  for (let i = 0; i < Math.min(48, timeseries.length); i++) {
    const pt = timeseries[i];
    const dt = pt?.data?.instant?.details || {};
    const sym = pt?.data?.next_1_hours?.summary?.symbol_code || pt?.data?.next_6_hours?.summary?.symbol_code || null;
    const vMps = Number(dt.wind_speed);
    const vKmh = Number.isFinite(vMps) ? Math.round(vMps * 3.6 * 10) / 10 : null;

    horaria.push({
      horarioIso: pt.time,
      temperaturaC: dt.air_temperature ?? null,
      umidadePct: dt.relative_humidity ?? null,
      ventoKmh: vKmh,
      simbolo: sym,
      descricao: traduzirSimbolo(sym),
      chuvaMm: pt?.data?.next_1_hours?.details?.precipitation_amount ?? pt?.data?.next_6_hours?.details?.precipitation_amount ?? 0
    });
  }

  // Diária: Agrupado por data no fuso de Brasília (America/Sao_Paulo)
  const fmtDiaSp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const mapaDias = new Map();

  for (const pt of timeseries) {
    const dObj = new Date(pt.time);
    const diaChave = fmtDiaSp.format(dObj); // AAAA-MM-DD

    if (!mapaDias.has(diaChave)) {
      mapaDias.set(diaChave, {
        dia: diaChave,
        temperaturas: [],
        chuvaTotal: 0,
        simbolos: [],
        pontosContados: 0
      });
    }

    const reg = mapaDias.get(diaChave);
    reg.pontosContados++;
    const temp = pt?.data?.instant?.details?.air_temperature;
    if (Number.isFinite(temp)) reg.temperaturas.push(temp);

    // Chuva sem dupla contagem: prefere next_1_hours onde houver, caso contrário usa next_6_hours
    if (pt?.data?.next_1_hours?.details?.precipitation_amount !== undefined) {
      reg.chuvaTotal += Number(pt.data.next_1_hours.details.precipitation_amount) || 0;
    } else if (pt?.data?.next_6_hours?.details?.precipitation_amount !== undefined) {
      reg.chuvaTotal += Number(pt.data.next_6_hours.details.precipitation_amount) || 0;
    }

    const sym = pt?.data?.next_12_hours?.summary?.symbol_code || pt?.data?.next_6_hours?.summary?.symbol_code || pt?.data?.next_1_hours?.summary?.symbol_code;
    if (sym) reg.simbolos.push(sym);
  }

  const diaria = [];
  for (const [dia, reg] of mapaDias.entries()) {
    const tempMinC = reg.temperaturas.length > 0 ? Math.min(...reg.temperaturas) : null;
    const tempMaxC = reg.temperaturas.length > 0 ? Math.max(...reg.temperaturas) : null;
    const simboloPredominante = reg.simbolos[0] || null;

    diaria.push({
      dia,
      tempMinC,
      tempMaxC,
      chuvaPrevistaMm: Math.round(reg.chuvaTotal * 10) / 10,
      simbolo: simboloPredominante,
      descricao: traduzirSimbolo(simboloPredominante),
      coberturaPontos: reg.pontosContados,
      completo: reg.pontosContados >= 4
    });
  }

  return {
    coordenadas: { latitude: lat, longitude: lon },
    atualizadoEm,
    agora,
    horaria,
    diaria,
    ...ATRIBUICAO_MET
  };
}

export function resetarCacheMemoria() {
  cacheMemoria.clear();
  voosAtivos.clear();
}
