import { ClimaPro } from './clima-pro.js';
import worker from './worker.js';

console.log('🧪 Iniciando Bateria de Testes do Clima & Defesa Civil Pro...');

let pass = 0;
function assert(cond, msg) {
  if (!cond) throw new Error('FALHA: ' + msg);
  pass++;
  console.log('  ✅ ' + msg);
}

const sp = ClimaPro.consultarClimaCidade('3550308');
assert(sp.ok === true && sp.cidade === 'São Paulo', 'Consulta clima por código IBGE de São Paulo');
assert(sp.previsao5Dias.length === 3, 'Retorna previsão estendida');
assert(sp.agroTelemetria !== undefined, 'Retorna telemetria agrícola de pulverização');

const cwb = ClimaPro.consultarClimaCidade('Curitiba');
assert(cwb.uf === 'PR' && cwb.alertaInmet === 'LARANJA_TEMPESTADE', 'Consulta clima por nome da cidade e identifica alerta INMET');

const resHttp = await worker.fetch(new Request('https://api.test/api/clima/alertas'));
assert(resHttp.status === 200, 'Worker responde HTTP 200 na rota /api/clima/alertas');

console.log(`\n🎉 Todos os ${pass} testes do Clima Pro passaram com 100% de sucesso!`);
