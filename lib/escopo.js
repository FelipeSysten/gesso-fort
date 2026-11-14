// Escopo (painel) dos dados: 'servicos' = /sistema, 'produtos' = /sistema-produtos.
// Os dois paineis usam os MESMOS endpoints de api/ (para nao estourar o limite de
// 12 Serverless Functions do plano Hobby da Vercel) e sao separados pela coluna
// `escopo` de cada tabela — ver db/migration-escopo.sql.
//
// O painel informa o escopo por query string (?escopo=produtos). Sem o parametro
// vale 'servicos', que e exatamente o que /sistema (sistema.html) envia hoje —
// por isso ele segue funcionando sem nenhuma alteracao.
//
// O nome e `escopo`, e nao `modulo`, porque `modulo` ja e o segmento dinamico
// de api/cadastros/[modulo].js (req.query.modulo = nome do cadastro).
const ESCOPOS = ['servicos', 'produtos'];
const ESCOPO_PADRAO = 'servicos';

// Devolve o escopo da requisicao, ou null quando o valor enviado e desconhecido
// (o endpoint responde 400 — melhor que gravar/ler no painel errado em silencio).
function getEscopo(req) {
  const raw = req.query && req.query.escopo;
  if (raw === undefined || raw === '') return ESCOPO_PADRAO;
  return ESCOPOS.indexOf(raw) >= 0 ? raw : null;
}

module.exports = { ESCOPOS, ESCOPO_PADRAO, getEscopo };
