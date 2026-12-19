# ⛅ Clima & Previsão do Tempo Pro API • 5.571 Municípios IBGE & MET Norway

> **API e SDK de Previsão Meteorológica Oficial para todos os 5.571 municípios do Brasil (IBGE) integrada diretamente ao MET Norway Locationforecast 2.0 (CC BY 4.0). Zero dados simulados ou inventados na borda Cloudflare Anycast.**

[![Status](https://img.shields.io/badge/Status-Produção%20Tier--1-success.svg)](#)
[![Infra](https://img.shields.io/badge/Infra-Cloudflare%20Workers%20Anycast-orange.svg)](#)
[![Fonte](https://img.shields.io/badge/Fonte-MET%20Norway%20CC%20BY%204.0-blue.svg)](#)
[![IBGE](https://img.shields.io/badge/IBGE-5.571%20Municípios-green.svg)](#)
[![License: Proprietary](https://img.shields.io/badge/License-Propriet%C3%A1ria-red.svg)](LICENSE)

---

## 🧭 Visão Geral e Transparência de Dados

O **Clima & Previsão do Tempo Pro** opera com uma política estrita de **zero dados inventados**:
1. **Previsão Real via MET Norway**: Utiliza o serviço global [Locationforecast 2.0 do Instituto Meteorológico da Noruega](https://api.met.no), licenciado sob [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
2. **Cobertura Completa do Brasil**: Cobre 100% dos 5.571 municípios brasileiros reconhecidos pelo IBGE (incluindo Fernando de Noronha).
3. **Agregação Diária no Fuso de Brasília**: A série diária é agrupada em tempo de execução no fuso `America/Sao_Paulo` (horário oficial de Brasília), evitando que dados noturnos caiam em dias incorretos.
4. **Acúmulo de Chuva sem Dupla Contagem**: A soma da precipitação diária prioriza intervalos de 1 hora onde existirem e completa com blocos de 6 horas, sem sobreposição.
5. **Tradução Oficial dos Símbolos**: Símbolos meteorológicos padronizados e traduzidos para o Português brasileiro conforme a legenda oficial `legend.csv` do MET Norway.
6. **Zero Fallback Falso**: Em caso de indisponibilidade temporária do serviço externo, a API entrega os dados em cache com `desatualizado: true` ou responde HTTP 503 — **nunca inventa temperaturas**.

---

## 📊 Matriz de Fontes e Licenciamento

| Dado / Recurso | Fonte Oficial | Licença / Termos |
|---|---|---|
| Previsão Meteorológica | MET Norway Locationforecast 2.0 | Creative Commons Attribution 4.0 International (CC BY 4.0) |
| Municípios, Nomes e UFs | Instituto Brasileiro de Geografia e Estatística (IBGE) | Dados Abertos Governamentais |
| Coordenadas de Referência | Base Geodésica Territorial da Ponte | Base local de 5.571 centros municipais |
| Legenda dos Símbolos | MET Norway Weathericons (`legend.csv`) | MIT / Open Data |

> **Atribuição Obrigatória:** Todas as respostas contêm o campo `atribuicao: "Dados: MET Norway (https://api.met.no) — CC BY 4.0"`.

---

## 🚀 Endpoints REST

- `GET /api/clima/health`: Telemetria, total de municípios monitorados e status do cluster.
- `GET /api/clima/fontes`: Transparência de licenças, provedores oficiais e termos.
- `GET /api/clima/municipios?q=curitiba&limite=10`: Busca e autocomplete de municípios com código IBGE e UF.
- `GET /api/clima/cidade/:ibgeOuNome`: Previsão meteorológica completa por código IBGE (ex: `3550308`) ou nome (ex: `Curitiba`). Se o nome for ambíguo em múltiplos estados (ex: `Bonito`), retorna HTTP 300 com os candidatos. Use `?uf=MS` para desambiguar.
- `GET /api/clima/coordenadas?lat=-23.5505&lon=-46.6333`: Previsão direta por latitude e longitude (truncadas em até 4 casas decimais conforme regra do MET).

---

## 💻 Uso do SDK Isomórfico

```javascript
import { ClimaPro } from 'clima-pro';

ClimaPro.configure({
  baseUrl: 'https://clima-pro-api.maputo2.workers.dev'
});

// 1. Consultar por código IBGE
const sp = await ClimaPro.consultarCidade('3550308');
console.log(`${sp.municipio.nome}: ${sp.agora.temperaturaC}°C, ${sp.agora.descricao}`);

// 2. Consultar por nome com desambiguação
const bonito = await ClimaPro.consultarCidade('Bonito', 'MS');
console.log('Previsão próxima:', bonito.diaria[0]);
```

---

## 🧪 Testes Automatizados (100% Offline)

A suíte de testes audita o código-fonte para assegurar que nenhum valor constante de temperatura ou alerta simulado permaneça no projeto:

```bash
node test.js
```

---

## 📄 Licença

Proprietária — todos os direitos reservados. Veja [LICENSE](LICENSE). Copyright (c) 2026 clepta2.

## Estado e fonte (2026-12-15)

- Fonte de previsão: MET Norway Locationforecast 2.0 (CC BY 4.0), com
  atribuição e cache respeitando `Expires`/`If-Modified-Since`; municípios
  IBGE embarcados no repositório. Sem chave obrigatória; cota gratuita por
  IP (chave enviada é ignorada e não eleva plano); escrita recusada (405).
- Worker ainda não publicado em conta Cloudflare localizada nesta data.
