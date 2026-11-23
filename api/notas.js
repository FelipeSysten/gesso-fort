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
        const rows = await sql`UPDATE notas SET numero = ${numero} WHERE id = ${insertedId} AND escopo = ${escopo} RETURNING *`;
        return res.status(201).json(toJson(rows[0]));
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
      return res.status(200).json(toJson(rows[0]));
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
