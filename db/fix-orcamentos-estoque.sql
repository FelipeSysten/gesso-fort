-- Gesso Fort — devolve ao estoque o que os ORÇAMENTOS separaram.
--
-- Por um tempo o orçamento também baixava o estoque. A regra agora é: só
-- pedido de venda e recibo baixam; o orçamento baixa quando vira pedido. Este
-- comando devolve aos produtos as quantidades que os orçamentos gravados nesse
-- período ainda seguram, e zera o registro de baixa deles (assim, se um deles
-- virar pedido de venda depois, o estoque baixa nessa hora, uma vez só).
--
-- COMO USAR: no editor de consultas (Vercel > Storage > Query), DESLIGUE a chave
-- "Read-only", cole tudo e clique em Run. É um comando só. Pode rodar mais de
-- uma vez: na segunda não devolve nada (os orçamentos já ficaram zerados).
-- Só mexe no painel de produtos; pedidos de venda e recibos não são tocados.
--
-- Resultado: quantos orçamentos foram liberados e em quantos produtos o
-- estoque voltou.

WITH orcamentos AS (
  SELECT id, estoque_mov FROM notas
  WHERE escopo = 'produtos' AND tipo = 'Orçamento'
    AND estoque_mov <> '{}'::jsonb AND estoque_mov->>'_ignorar' IS NULL
),
quantidades AS (
  SELECT e.key::int AS produto_id, sum(e.value::numeric) AS qtd
  FROM orcamentos o, jsonb_each_text(o.estoque_mov) e
  GROUP BY e.key
),
devolvido AS (
  UPDATE produtos p SET estoque = p.estoque + q.qtd
  FROM quantidades q
  WHERE p.id = q.produto_id AND p.escopo = 'produtos'
  RETURNING p.id
),
liberados AS (
  UPDATE notas n SET estoque_mov = '{}'::jsonb
  FROM orcamentos o
  WHERE n.id = o.id
  RETURNING n.id
)
SELECT
  (SELECT count(*) FROM liberados) AS orcamentos_liberados,
  (SELECT count(*) FROM devolvido) AS produtos_com_estoque_devolvido;
