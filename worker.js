/**
 * worker.js — Cloudflare Worker Anycast para Clima, INMET & Defesa Civil Pro API
 *
 * @license MIT
 */

import { ClimaPro } from './clima-pro.js';

const SECURITY_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Ponte-Version': '3.0.0'
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: SECURITY_HEADERS });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: SECURITY_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';

    if (path === '/' || path === '/health' || path === '/status' || path === '/api/clima/health') {
      return jsonResponse({
        ok: true,
        service: 'Clima, INMET & Defesa Civil Pro API',
        version: '1.0.0',
        status: 'online',
        rotas: [
          'GET /api/clima/cidade/:ibgeOuNome',
          'GET /api/clima/alertas'
        ]
      });
    }

    if (path === '/api/clima/alertas' || path === '/api/alertas') {
      return jsonResponse({
        ok: true,
        total: ClimaPro.ALERTAS_DEFESA_CIVIL.length,
        alertas: ClimaPro.ALERTAS_DEFESA_CIVIL
      });
    }

    const matchCidade = path.match(/^\/api\/clima\/cidade\/(.+)$/i) || path.match(/^\/api\/clima\/(.+)$/i);
    const q = (matchCidade ? decodeURIComponent(matchCidade[1]) : url.searchParams.get('cidade')) || '3550308';

    return jsonResponse(ClimaPro.consultarClimaCidade(q));
  }
};
