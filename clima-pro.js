/**
 * clima-pro.js
 * SDK Oficial para Node.js, Browser e Edge Runtimes
 * Clima & Previsão do Tempo Pro API — Meteorologia Real MET Norway & 5.571 Municípios IBGE
 *
 * @license MIT
 * @see https://github.com/clepta2/clima-pro
 */

export class ClimaPro {
  static baseUrl = '';
  static apiKey = '';

  /**
   * Configura o cliente global com URL base e chave de autenticação
   * @param {Object} config - { apiKey?: string, baseUrl: string }
   */
  static configure(config = {}) {
    if (config.baseUrl) this.baseUrl = config.baseUrl.replace(/\/$/, '');
    if (config.apiKey) this.apiKey = config.apiKey;
  }

  static _getHeaders() {
    const headers = {
      'Accept': 'application/json',
      'User-Agent': 'ClimaPro-SDK/2.0.0'
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
      headers['x-api-key'] = this.apiKey;
    }
    return headers;
  }

  static async _fetchJson(caminho) {
    if (!this.baseUrl) {
      throw new Error('ClimaPro: configure a URL base via ClimaPro.configure({ baseUrl: "https://..." }).');
    }
    const resp = await fetch(`${this.baseUrl}${caminho}`, {
      method: 'GET',
      headers: this._getHeaders()
    });
    const dados = await resp.json().catch(() => null);
    if (!resp.ok) {
      const msg = dados?.mensagem || dados?.erro || `HTTP ${resp.status}`;
      const err = new Error(`ClimaPro: ${msg}`);
      err.status = resp.status;
      err.dados = dados;
      throw err;
    }
    return dados;
  }

  /**
   * Consulta telemetria e integridade do cluster
   */
  static async getHealth() {
    return this._fetchJson('/api/clima/health');
  }

  /**
   * Consulta transparência de fontes e termos de licença
   */
  static async getFontes() {
    return this._fetchJson('/api/clima/fontes');
  }

  /**
   * Busca e lista municípios por nome ou código IBGE
   */
  static async listarMunicipios(busca = '', uf = '', limite = 20) {
    const q = new URLSearchParams();
    if (busca) q.set('q', busca);
    if (uf) q.set('uf', uf);
    if (limite) q.set('limite', String(limite));
    const qs = q.toString();
    return this._fetchJson(`/api/clima/municipios${qs ? '?' + qs : ''}`);
  }

  /**
   * Consulta previsão meteorológica por código IBGE ou nome da cidade
   * @param {string} ibgeOuNome - Ex: '3550308' ou 'Curitiba'
   * @param {string} [uf] - Ex: 'PR' para desambiguar
   */
  static async consultarCidade(ibgeOuNome, uf = '') {
    const qUf = uf ? `?uf=${encodeURIComponent(uf)}` : '';
    return this._fetchJson(`/api/clima/cidade/${encodeURIComponent(ibgeOuNome)}${qUf}`);
  }

  /**
   * Consulta previsão meteorológica direta por coordenadas
   * @param {number} latitude 
   * @param {number} longitude 
   */
  static async consultarCoordenadas(latitude, longitude) {
    return this._fetchJson(`/api/clima/coordenadas?lat=${latitude}&lon=${longitude}`);
  }
}

export default ClimaPro;