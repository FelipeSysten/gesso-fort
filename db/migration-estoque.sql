-- Gesso Fort — baixa de estoque no painel de produtos: pedidos de venda e
-- recibos baixam a quantidade do estoque assim que são gravados (orçamento não
-- mexe no estoque; baixa quando vira pedido de venda).
--
-- Rode UMA VEZ no SQL editor do Neon. Seguro de rodar mais de uma vez.
--
-- Cria em cada documento o registro do que ele já baixou do estoque
-- (estoque_mov: {"<id do produto>": quantidade}). É por ele que o sistema
-- baixa, ajusta (ao editar) e devolve (ao cancelar) o estoque sem nunca
-- descontar duas vezes.
--
-- Os documentos que JÁ EXISTEM quando você roda este arquivo ficam marcados
-- para não mexer no estoque ({"_ignorar": true}): são vendas anteriores, que o
-- estoque cadastrado já considera (ou importadas do sistema anterior). Só as
-- vendas feitas a partir de agora movimentam o estoque.
--
-- Enquanto esta coluna não existir, o sistema continua emitindo documentos
-- normalmente — só não baixa o estoque (api/notas.js).

-- É um comando só (bloco DO): o editor de consultas da Vercel (Storage > Query)
-- só aceita um comando por vez. Desligue a chave "Read-only" antes de rodar.

DO $$
BEGIN
  ALTER TABLE notas ADD COLUMN IF NOT EXISTS estoque_mov JSONB;
  UPDATE notas SET estoque_mov = '{"_ignorar": true}' WHERE estoque_mov IS NULL;
  ALTER TABLE notas ALTER COLUMN estoque_mov SET DEFAULT '{}';
  ALTER TABLE notas ALTER COLUMN estoque_mov SET NOT NULL;
END $$;
