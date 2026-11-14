const { getSql } = require('../../lib/db');
const { isAuthed } = require('../../lib/auth');
const { getEntry, qi, dbCol, coerce, toJson } = require('../../lib/cadastros');
const { getEscopo } = require('../../lib/escopo');

// /api/cadastros/:modulo atende lista/criacao (GET, POST) e
// /api/cadastros/:modulo?id=5 atende edicao/exclusao (PUT, PATCH, DELETE).
// So um segmento dinamico de path (:modulo, confirmado suportado pela Vercel
// fora do Next.js) — o id do registro vai por query string para nao precisar
// de um segundo segmento dinamico (evita o limite de 12 Serverless Functions
// do plano Hobby e a rota [[...id]] que nao é reconhecida fora do Next.js).
// ?escopo=produtos separa os cadastros de /sistema-produtos dos de /sistema
// (padrao 'servicos') — toda consulta abaixo filtra pela coluna `escopo`.
// (O parametro nao pode se chamar `modulo`: esse nome ja e o segmento da URL.)
module.exports = async (req, res) => {
  const entry = getEntry(req.query.modulo);
  if (!entry) return res.status(404).json({ error: 'cadastro desconhecido' });

  try {
    if (!isAuthed(req)) return res.status(401).json({ error: 'unauthorized' });
    const sql = getSql();
    const escopo = getEscopo(req);
    if (!escopo) return res.status(400).json({ error: 'escopo invalido' });
    const { id } = req.query;

    if (id === undefined) {
      if (req.method === 'GET') {
        const rows = await sql('SELECT * FROM ' + qi(entry.table) + ' WHERE escopo = $1 ORDER BY created_at DESC', [escopo]);
        return res.status(200).json(rows.map((r) => toJson(entry, r)));
      }

      if (req.method === 'POST') {
        const b = req.body || {};
        const dbColumns = [...entry.cols.map((k) => qi(dbCol(entry, k))), 'escopo'];
        const values = [...entry.cols.map((k) => coerce(entry, k, b[k])), escopo];
        const placeholders = values.map((_, i) => '$' + (i + 1));
        const text = 'INSERT INTO ' + qi(entry.table) + ' (' + dbColumns.join(', ') + ') VALUES (' + placeholders.join(', ') + ') RETURNING *';
        const rows = await sql(text, values);
        return res.status(201).json(toJson(entry, rows[0]));
      }

      res.setHeader('Allow', 'GET, POST');
      return res.status(405).end();
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const b = req.body || {};
      const keys = entry.cols.filter((k) => Object.prototype.hasOwnProperty.call(b, k));
      if (!keys.length) return res.status(400).json({ error: 'nada para atualizar' });
      const values = keys.map((k) => coerce(entry, k, b[k]));
      const setSql = keys.map((k, i) => qi(dbCol(entry, k)) + ' = $' + (i + 1)).join(', ');
      const text = 'UPDATE ' + qi(entry.table) + ' SET ' + setSql + ' WHERE id = $' + (values.length + 1) + ' AND escopo = $' + (values.length + 2) + ' RETURNING *';
      const rows = await sql(text, [...values, id, escopo]);
      if (!rows.length) return res.status(404).json({ error: 'registro nao encontrado' });
      return res.status(200).json(toJson(entry, rows[0]));
    }

    if (req.method === 'DELETE') {
      await sql('DELETE FROM ' + qi(entry.table) + ' WHERE id = $1 AND escopo = $2', [id, escopo]);
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'PUT, PATCH, DELETE');
    return res.status(405).end();
  } catch (err) {
    if (err.code === 'DB_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'Banco de dados ainda não configurado.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Erro interno, tente novamente.' });
  }
};
