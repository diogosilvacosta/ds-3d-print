// PREÇOS DOS CONFIGURADORES — é só trocar "null" pelo preço em euros (ex.: 12.5).
// Enquanto estiver "null", o site mostra "Preço por orçamento".
export const PRECOS = {
  'placas-de-porta': null,        // por unidade
  'topos-de-bolo': null,          // por unidade
  'bases-funko': null,            // por unidade
  'letreiros': { porCm: null, luzPorCm: null },   // por cm de largura; luzPorCm soma-se quando tem luz

  // brindes para empresas: preço POR UNIDADE em cada quantidade
  'empresas': {
    'porta-chaves':  { 25: null, 50: null, 100: null },
    'iman':          { 25: null, 50: null, 100: null },
    'base-copo':     { 25: null, 50: null, 100: null },
    'placa':         { 25: null, 50: null, 100: null },
  },
};
