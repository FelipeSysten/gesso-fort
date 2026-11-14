const { getSql } = require('../lib/db');
const { isAuthed } = require('../lib/auth');
const { getEscopo } = require('../lib/escopo');

// /api/produtos atende lista/criacao (GET, POST) e /api/produtos?id=5 atende
// edicao/exclusao (PUT, DELETE).
// ?escopo=produtos separa o catalogo de /sistema-produtos do de /sistema
// (padrao 'servicos') — toda consulta abaixo filtra pela coluna `escopo`.
function toJson(r) {
  return { id: String(r.id), cod: r.cod, nome: r.nome, cat: r.cat, un: r.un, preco: Number(r.preco), estoque: Number(r.estoque) };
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
        const rows = await sql`SELECT * FROM produtos WHERE escopo = ${escopo} ORDER BY created_at DESC`;
        return res.status(200).json(rows.map(toJson));
      }

      if (req.method === 'POST') {
        const b = req.body || {};
        if (!b.nome) return res.status(400).json({ error: 'nome obrigatorio' });
        const rows = await sql`
          INSERT INTO produtos (cod, nome, cat, un, preco, estoque, escopo)
          VALUES (${b.cod || ''}, ${b.nome}, ${b.cat || ''}, ${b.un || ''}, ${Number(b.preco) || 0}, ${Number(b.estoque) || 0}, ${escopo})
          RETURNING *
        `;
        return res.status(201).json(toJson(rows[0]));
      }

      res.setHeader('Allow', 'GET, POST');
      return res.status(405).end();
    }

    if (req.method === 'PUT') {
      const b = req.body || {};
      const rows = await sql`
        UPDATE produtos SET
          cod = ${b.cod || ''}, nome = ${b.nome}, cat = ${b.cat || ''}, un = ${b.un || ''},
          preco = ${Number(b.preco) || 0}, estoque = ${Number(b.estoque) || 0}
        WHERE id = ${id} AND escopo = ${escopo}
        RETURNING *
      `;
      if (!rows.length) return res.status(404).json({ error: 'produto nao encontrado' });
      return res.status(200).json(toJson(rows[0]));
    }

    if (req.method === 'DELETE') {
      await sql`DELETE FROM produtos WHERE id = ${id} AND escopo = ${escopo}`;
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'PUT, DELETE');
    return res.status(405).end();
  } catch (err) {
    if (err.code === 'DB_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'Banco de dados ainda não configurado.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Erro interno, tente novamente.' });
  }
};
