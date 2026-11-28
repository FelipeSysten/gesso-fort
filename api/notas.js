const { getSql } = require('../lib/db');
const { isAuthed } = require('../lib/auth');
const { formatDataBR } = require('../lib/format');
const { getEscopo } = require('../lib/escopo');

// /api/notas atende lista/criacao (GET, POST) e /api/notas?id=5 atende PATCH.
// ?escopo=produtos separa os documentos de /sistema-produtos dos de /sistema
// (padrao 'servicos') — toda consulta abaixo filtra pela coluna `escopo`.
// O cliente do documento so e gravado se for do mesmo escopo (subselect em
// clientes), para um painel nunca apontar para um cliente do outro.
function toJson(r) {
  return {
    id: String(r.id),
    numero: r.numero,
    tipo: r.tipo,
    cliente: r.cliente_id === null ? null : String(r.cliente_id),
    itens: r.itens,
    desc: Number(r.desconto),
    obs: r.obs,
    sit: r.sit,
    validade: r.validade,
    formaPgto: r.forma_pgto || '',
    // o que este documento baixou do estoque ({id do produto: qtd}) — a tela usa
    // para o aviso de estoque ao editar um pedido ja gravado
    estoqueMov: r.estoque_mov && !r.estoque_mov._ignorar ? r.estoque_mov : {},
    // false = coluna estoque_mov ainda nao existe no banco (falta rodar
    // db/migration-estoque.sql): a tela avisa que a baixa esta desligada
    estoqueAtivo: r.estoque_mov !== undefined,
    data: formatDataBR(r.created_at)
  };
}

// A coluna forma_pgto chegou depois (db/migration-pagamento.sql). Enquanto ela
// nao existir no banco, grava o documento sem a forma de pagamento em vez de
// derrubar a emissao de orcamentos e pedidos com erro 500.
async function comFormaPgto(run) {
  try {
    return await run(true);
  } catch (err) {
    if (err && err.code === '42703' && /forma_pgto/.test(err.message || '')) return run(false);
    throw err;
  }
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : null);

// ---- baixa de estoque (so no painel de produtos)
// Orcamento, Pedido de Venda e Recibo separam/baixam o estoque assim que sao
// gravados; transformar o orcamento em pedido aproveita o que ja foi separado.
// Cada documento guarda em estoque_mov o que ja baixou de cada produto
// ({"<id do produto>": qtd}). Depois de qualquer gravacao, calcula o que
// deveria estar baixado agora e movimenta so a diferenca — assim criar,
// editar (mudar quantidade, tirar item), transformar orcamento em pedido e
// cancelar mantem o estoque certo, sem nunca descontar duas vezes.
// {"_ignorar": true} = documento que nao mexe no estoque (importado do sistema
// anterior, ou ja existente quando a coluna foi criada — db/migration-estoque.sql).
const TIPOS_QUE_BAIXAM = ['Orçamento', 'Pedido de Venda', 'Recibo'];
const ESCOPOS_COM_ESTOQUE = ['produtos'];

// item do documento -> produto do catalogo: pelo id (pid, gravado ao adicionar
// o item), senao pelo codigo, senao pelo nome
function produtoDoItem(item, produtos) {
  const pid = item.pid !== undefined && item.pid !== null ? String(item.pid) : '';
  if (pid) { const p = produtos.find((x) => String(x.id) === pid); if (p) return p; }
  const cod = String(item.cod || '').trim();
  if (cod) { const p = produtos.find((x) => String(x.cod || '').trim() === cod); if (p) return p; }
  const nome = String(item.nome || '').trim().toUpperCase();
  return nome ? produtos.find((x) => String(x.nome || '').trim().toUpperCase() === nome) || null : null;
}

async function movimentarEstoque(sql, escopo, row) {
  // coluna ainda nao criada (migracao nao rodada) ou painel sem estoque: nada a fazer
  if (!row || row.estoque_mov === undefined || ESCOPOS_COM_ESTOQUE.indexOf(escopo) < 0) return row;
  const aplicado = row.estoque_mov || {};
  if (aplicado._ignorar) return row;
  const desejado = {};
  if (TIPOS_QUE_BAIXAM.indexOf(row.tipo) >= 0 && row.sit !== 'Cancelado') {
    const produtos = await sql`SELECT id, cod, nome FROM produtos WHERE escopo = ${escopo}`;
    (Array.isArray(row.itens) ? row.itens : []).forEach((item) => {
      const p = produtoDoItem(item, produtos);
      const qtd = Number(item.qtd) || 0;
      if (p && qtd) desejado[p.id] = Math.round(((desejado[p.id] || 0) + qtd) * 1000) / 1000;
    });
  }
  const delta = {};
  new Set([...Object.keys(aplicado), ...Object.keys(desejado)]).forEach((id) => {
    const d = Math.round(((desejado[id] || 0) - (Number(aplicado[id]) || 0)) * 1000) / 1000;
    if (d) delta[id] = d;
  });
  if (!Object.keys(delta).length) return row;
  // um unico comando: baixa/devolve o estoque e registra o novo estado no documento
  const rows = await sql(
    'WITH mov AS (UPDATE produtos p SET estoque = p.estoque - d.qtd::numeric FROM jsonb_each_text($1::jsonb) d(id, qtd)' +
    ' WHERE p.id = d.id::int AND p.escopo = $2 RETURNING p.id)' +
    ' UPDATE notas SET estoque_mov = $3::jsonb WHERE id = $4 AND escopo = $2 RETURNING *',
    [JSON.stringify(delta), escopo, JSON.stringify(desejado), row.id]
  );
  return rows[0] || row;
}

module.exports = async (req, res) => {
  try {
    if (!isAuthed(req)) return res.status(401).json({ error: 'unauthorized' });
    const sql = getSql();
    const escopo = getEscopo(req);
    if (!escopo) return res.status(400).json({ error: 'escopo invalido' });
    const { id } = req.query;

    if (id === undefined) {
      if (req.method === 'GET') {
        const rows = await sql`SELECT * FROM notas WHERE escopo = ${escopo} ORDER BY created_at DESC`;
        return res.status(200).json(rows.map(toJson));
      }

      if (req.method === 'POST') {
        const b = req.body || {};
        if (!b.tipo || !Array.isArray(b.itens) || !b.itens.length) {
          return res.status(400).json({ error: 'tipo e itens sao obrigatorios' });
        }
        const clienteId = b.clienteId ? parseInt(b.clienteId, 10) : null;
        // Campos opcionais: validade/entrega e forma de pagamento vem da tela de
        // novo documento; numero, emissao e situacao de origem so da importacao
        // de CSV (listagens do sistema anterior). Sem eles vale o comportamento
        // de sempre — 'Pendente', data de agora e numero igual ao id.
        const sit = ['Pendente', 'Importado', 'Cancelado'].indexOf(b.sit) >= 0 ? b.sit : 'Pendente';
        const emissaoMs = typeof b.emissao === 'string' && b.emissao ? Date.parse(b.emissao) : NaN;
        const params = [
          b.tipo,
          Number.isNaN(clienteId) ? null : clienteId,
          JSON.stringify(b.itens),
          Number(b.desc) || 0,
          b.obs || '',
          sit,
          texto(b.validade, 40) || '',
          escopo,
          Number.isNaN(emissaoMs) ? null : new Date(emissaoMs).toISOString()
        ];
        const formaPgto = texto(b.formaPgto, 30) || '';
        const inserted = await comFormaPgto((pg) => sql(
          'INSERT INTO notas (tipo, cliente_id, itens, desconto, obs, sit, validade, escopo, created_at' + (pg ? ', forma_pgto' : '') + ')' +
          ' VALUES ($1, (SELECT id FROM clientes WHERE id = $2::int AND escopo = $8), $3::jsonb, $4, $5, $6, $7, $8,' +
          ' COALESCE($9::timestamptz, now())' + (pg ? ', $10' : '') + ') RETURNING id',
          pg ? [...params, formaPgto] : params
        ));
        const insertedId = inserted[0].id;
        const numero = texto(b.numero, 20) || String(insertedId).padStart(6, '0');
        // semEstoque: documento importado do sistema anterior — venda antiga, que
        // o estoque cadastrado ja considera; nunca movimenta o estoque
        let rows = await sql`UPDATE notas SET numero = ${numero} WHERE id = ${insertedId} AND escopo = ${escopo} RETURNING *`;
        if (b.semEstoque && rows[0] && rows[0].estoque_mov !== undefined) {
          rows = await sql`UPDATE notas SET estoque_mov = '{"_ignorar": true}'::jsonb WHERE id = ${insertedId} AND escopo = ${escopo} RETURNING *`;
        }
        return res.status(201).json(toJson(await movimentarEstoque(sql, escopo, rows[0])));
      }

      res.setHeader('Allow', 'GET, POST');
      return res.status(405).end();
    }

    if (req.method === 'PATCH') {
      const b = req.body || {};
      // Cada campo so e alterado quando enviado (edicao completa); em um PATCH so
      // de status (ex: cancelar) os demais vem ausentes e ficam como estao.
      const clienteIdParsed = b.clienteId ? parseInt(b.clienteId, 10) : null;
      const novoClienteId = Object.prototype.hasOwnProperty.call(b, 'clienteId')
        ? (Number.isNaN(clienteIdParsed) ? null : clienteIdParsed)
        : null;
      const params = [
        b.sit ?? null,
        b.tipo ?? null,
        novoClienteId,
        b.obs ?? null,
        b.desc ?? null,
        Array.isArray(b.itens) ? JSON.stringify(b.itens) : null,
        texto(b.validade, 40),
        id,
        escopo
      ];
      const formaPgto = texto(b.formaPgto, 30);
      const rows = await comFormaPgto((pg) => sql(
        'UPDATE notas SET sit = COALESCE($1, sit), tipo = COALESCE($2, tipo),' +
        ' cliente_id = COALESCE((SELECT id FROM clientes WHERE id = $3::int AND escopo = $9), cliente_id),' +
        ' obs = COALESCE($4, obs), desconto = COALESCE($5::numeric, desconto), itens = COALESCE($6::jsonb, itens),' +
        ' validade = COALESCE($7, validade)' + (pg ? ', forma_pgto = COALESCE($10, forma_pgto)' : '') +
        ' WHERE id = $8 AND escopo = $9 RETURNING *',
        pg ? [...params, formaPgto] : params
      ));
      if (!rows.length) return res.status(404).json({ error: 'documento nao encontrado' });
      return res.status(200).json(toJson(await movimentarEstoque(sql, escopo, rows[0])));
    }

    res.setHeader('Allow', 'PATCH');
    return res.status(405).end();
  } catch (err) {
    if (err.code === 'DB_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'Banco de dados ainda não configurado.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Erro interno, tente novamente.' });
  }
};
