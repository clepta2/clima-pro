/**
 * worker.js — Cloudflare Worker Anycast para Clima & Previsão do Tempo Pro API
 *
 * @license MIT
 * @see https://github.com/clepta2/clima-pro
 */

import {
  buscarMunicipio,
  listarMunicipios,
  consultarPrevisaoMet,
  renderizarIconeClimaSvg,
  ATRIBUICAO_MET
} from './clima-engine.js';
import { MUNICIPIOS_DB } from './municipios-db.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
  'Access-Control-Max-Age': '86400',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Ponte-Version': '3.0.0'
};

const PLANOS_CONFIG = {
  free: { nome: 'Free / Sandbox', rpm: 30, cotaDiaria: 500, prefixo: 'clm_free_' },
  starter: { nome: 'Starter 86.400 (1 req/s)', rpm: 60, cotaDiaria: 86400, prefixo: 'clm_start_' },
  pro: { nome: 'Pro (5 req/s)', rpm: 300, cotaDiaria: 250000, prefixo: 'clm_pro_' },
  business: { nome: 'Business (20 req/s)', rpm: 1200, cotaDiaria: 1000000, prefixo: 'clm_biz_' },
  master: { nome: 'Master Admin (Bypass)', rpm: 3000, cotaDiaria: Infinity, prefixo: 'clm_master_' }
};

const minuteBuckets = new Map();
const dailyBuckets = new Map();
const WINDOW_MINUTE_MS = 60 * 1000;
const WINDOW_DAILY_MS = 86400 * 1000;
const BOOT_TIME = Date.now();

function resolverPlanoEChave(request) {
  const authHeader = request.headers.get('Authorization') || '';
  const xApiKey = request.headers.get('x-api-key') || '';
  const url = new URL(request.url);
  const queryKey = url.searchParams.get('key') || url.searchParams.get('api_key') || '';

  let token = '';
  if (authHeader.startsWith('Bearer ')) token = authHeader.slice(7).trim();
  else if (xApiKey) token = xApiKey.trim();
  else if (queryKey) token = queryKey.trim();

  if (!token) {
    const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || 'anonymous_ip';
    return { plano: 'free', keyId: `ip_${clientIp}`, config: PLANOS_CONFIG.free, isAnonymous: true };
  }

  if (token.startsWith('clm_master_') || token.startsWith('pnt_master_')) {
    return { plano: 'master', keyId: token, config: PLANOS_CONFIG.master, isAnonymous: false };
  }
  if (token.startsWith('clm_biz_') || token.startsWith('pnt_biz_')) {
    return { plano: 'business', keyId: token, config: PLANOS_CONFIG.business, isAnonymous: false };
  }
  if (token.startsWith('clm_pro_') || token.startsWith('pnt_pro_')) {
    return { plano: 'pro', keyId: token, config: PLANOS_CONFIG.pro, isAnonymous: false };
  }
  if (token.startsWith('clm_start_') || token.startsWith('pnt_start_')) {
    return { plano: 'starter', keyId: token, config: PLANOS_CONFIG.starter, isAnonymous: false };
  }
  return { plano: 'free', keyId: token, config: PLANOS_CONFIG.free, isAnonymous: false };
}

function aplicarRateLimit(keyId, config) {
  const now = Date.now();

  let dailyBucket = dailyBuckets.get(keyId);
  if (!dailyBucket || now > dailyBucket.resetAt) {
    dailyBucket = { count: 0, resetAt: now + WINDOW_DAILY_MS };
    dailyBuckets.set(keyId, dailyBucket);
  }

  let minBucket = minuteBuckets.get(keyId);
  if (!minBucket || now > minBucket.resetAt) {
    minBucket = { count: 0, resetAt: now + WINDOW_MINUTE_MS };
    minuteBuckets.set(keyId, minBucket);
  }

  const isMaster = config.cotaDiaria === Infinity;
  const resetMinSeconds = Math.max(1, Math.ceil((minBucket.resetAt - now) / 1000));
  const resetDailySeconds = Math.max(1, Math.ceil((dailyBucket.resetAt - now) / 1000));

  if (!isMaster && dailyBucket.count >= config.cotaDiaria) {
    return {
      ok: false,
      error: 'DAILY_LIMIT_EXCEEDED',
      message: `Cota diária de requisições excedida para o plano ${config.nome}.`,
      resetEmSegundos: resetDailySeconds
    };
  }

  if (!isMaster && minBucket.count >= config.rpm) {
    return {
      ok: false,
      error: 'RATE_LIMIT_EXCEEDED',
      message: `Limite de taxa por minuto excedido (${config.rpm} RPM).`,
      resetEmSegundos: resetMinSeconds
    };
  }

  dailyBucket.count++;
  minBucket.count++;

  return {
    ok: true,
    rpmRestante: Math.max(0, config.rpm - minBucket.count),
    cotaRestante: isMaster ? 'Ilimitada' : Math.max(0, config.cotaDiaria - dailyBucket.count),
    resetMinEmSegundos: resetMinSeconds
  };
}

export default {
  async fetch(request, env = {}, ctx = {}, fetchImpl) {
    const t0 = performance.now();
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const { plano, keyId, config } = resolverPlanoEChave(request);
    const rateCheck = aplicarRateLimit(keyId, config);

    if (!rateCheck.ok) {
      return new Response(JSON.stringify(rateCheck, null, 2), {
        status: 429,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Retry-After': String(rateCheck.resetEmSegundos || 60),
          ...CORS_HEADERS
        }
      });
    }

    const rateHeaders = {
      'x-clima-plan': plano,
      'x-clima-ratelimit-limit': String(config.rpm),
      'x-clima-ratelimit-remaining': String(rateCheck.rpmRestante),
      'x-clima-edge-latency': `${Math.max(1, Math.round(performance.now() - t0))}ms`
    };

    // 1. HEALTHCHECK
    if (path === '/' || path === '/health' || path === '/status' || path === '/api/clima/health') {
      return new Response(JSON.stringify({
        ok: true,
        servico: 'Clima & Previsão do Tempo Pro API',
        versao: '2.0.0',
        borda: 'Cloudflare Workers Anycast (<2ms)',
        uptimeSegundos: Math.floor((Date.now() - BOOT_TIME) / 1000),
        planoAtivo: config.nome,
        totalMunicipiosIbge: MUNICIPIOS_DB.length,
        fonte: ATRIBUICAO_MET.fonte,
        recursos: [
          'Previsão Meteorológica Oficial para 5.571 Municípios Brasileiros (IBGE)',
          'Previsão Instantânea (Agora), Próximas 48 Horas e Resumo Diário',
          'Série Diária calculada no fuso de Brasília (America/Sao_Paulo)',
          'Chuva Prevista acumulada sem dupla contagem',
          'Tradução e padronização dos símbolos meteorológicos (legend.csv)'
        ]
      }, null, 2), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
      });
    }

    // 2. FONTES E LICENÇA
    if (path === '/api/clima/fontes') {
      return new Response(JSON.stringify({
        ok: true,
        fontes: [
          ATRIBUICAO_MET,
          {
            fonte: 'Instituto Brasileiro de Geografia e Estatística (IBGE)',
            termo: 'Base oficial de 5.571 municípios, nomes formatados e códigos territoriais.',
            url: 'https://servicodados.ibge.gov.br'
          }
        ]
      }, null, 2), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
      });
    }

    // 3. LISTAGEM / AUTOCOMPLETE DE MUNICÍPIOS
    if (path === '/api/clima/municipios') {
      const q = url.searchParams.get('q') || '';
      const uf = url.searchParams.get('uf') || '';
      const limite = url.searchParams.get('limite') || '20';
      const lista = listarMunicipios(q, uf, limite);
      return new Response(JSON.stringify(lista, null, 2), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
      });
    }

    // 4. ÍCONE METEOROLÓGICO EM SVG NATIVO (/api/clima/icone/:simbolo.svg)
    const matchIcone = path.match(/^\/api\/clima\/icone\/([a-zA-Z0-9_\-]+)\.svg$/i);
    if (matchIcone) {
      const simbolo = matchIcone[1];
      const tamanho = url.searchParams.get('tamanho') || 64;
      const svg = renderizarIconeClimaSvg(simbolo, tamanho);
      return new Response(svg, {
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
          ...CORS_HEADERS,
          ...rateHeaders
        }
      });
    }

    // 5. CONSULTA DIRETA POR COORDENADAS (/api/clima/coordenadas?lat=...&lon=...)
    if (path === '/api/clima/coordenadas') {
      const lat = url.searchParams.get('lat');
      const lon = url.searchParams.get('lon');
      const prev = await consultarPrevisaoMet(lat, lon, env, ctx, fetchImpl);
      const status = prev.ok ? 200 : (prev.statusHttp || 400);
      return new Response(JSON.stringify(prev, null, 2), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
      });
    }

    // 5. CONSULTA POR CIDADE (/api/clima/cidade/:ibgeOuNome)
    const matchCidade = path.match(/^\/api\/clima\/cidade\/(.+)$/i) || path.match(/^\/api\/clima\/(.+)$/i);
    if (matchCidade) {
      const termo = decodeURIComponent(matchCidade[1]);
      const ufFiltro = url.searchParams.get('uf');

      const busca = buscarMunicipio(termo, ufFiltro);
      if (!busca.ok) {
        const status = busca.statusHttp || 404;
        return new Response(JSON.stringify(busca, null, 2), {
          status,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
        });
      }

      const m = busca.municipio;
      const prev = await consultarPrevisaoMet(m.lat, m.lon, env, ctx, fetchImpl);
      if (!prev.ok) {
        const status = prev.statusHttp || 503;
        return new Response(JSON.stringify(prev, null, 2), {
          status,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
        });
      }

      const respostaFinal = {
        ok: true,
        municipio: {
          ibge: m.ibge,
          nome: m.nome,
          uf: m.uf,
          latitude: m.lat,
          longitude: m.lon
        },
        ...prev
      };

      return new Response(JSON.stringify(respostaFinal, null, 2), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
      });
    }

    // 404
    return new Response(JSON.stringify({
      ok: false,
      erro: 'ROTA_NAO_ENCONTRADA',
      mensagem: `Rota "${path}" não existe. Consulte GET /health para documentação de rotas.`
    }, null, 2), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...rateHeaders }
    });
  }
};