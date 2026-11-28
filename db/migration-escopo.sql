-- Gesso Fort — separa os dados de /sistema (servicos) e /sistema-produtos (produtos).
--
-- Rode este arquivo UMA VEZ no SQL editor do Neon, ANTES de publicar a versao
-- do site que traz o painel /sistema-produtos. A ordem importa: a API nova
-- filtra pela coluna `escopo` em toda consulta, entao sem a coluna ela devolve
-- erro 500 (inclusive em /sistema). Ja a API antiga funciona normalmente com a
-- coluna criada — por isso migrar primeiro e publicar depois nao tem risco.
--
-- Seguro de rodar mais de uma vez (IF NOT EXISTS) e nao apaga nem altera nada:
-- todo registro que ja existe recebe escopo = 'servicos', ou seja, continua
-- pertencendo ao /sistema exatamente como hoje. O painel de produtos comeca
-- vazio e grava com escopo = 'produtos'.
--
-- Ficam de fora, de proposito: `servicos` (catalogo de mao de obra, so existe
-- no /sistema) e `leads` (solicitacoes do site, tambem so do /sistema).

-- É um comando só (bloco DO): o editor de consultas da Vercel (Storage > Query)
-- só aceita um comando por vez. Desligue a chave "Read-only" antes de rodar.

DO $$
BEGIN
  ALTER TABLE clientes        ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE notas           ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE produtos        ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';

  -- Cadastros genericos servidos por api/cadastros/[modulo] (lib/cadastros.js)
  ALTER TABLE fornecedores    ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE vendedores      ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE pedcompra       ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE notaentrada     ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE mde             ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE faturamento     ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE receber         ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE pagar           ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE banco           ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE agenda          ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE tributacoes     ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE cfop            ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE boletos         ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE xmls            ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE usuarios        ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE grupos          ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
  ALTER TABLE caixa           ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'servicos';
END $$;

-- Conferencia (opcional): quantos registros ha em cada painel.
-- SELECT 'clientes' AS tabela, escopo, count(*) FROM clientes GROUP BY escopo
-- UNION ALL SELECT 'notas', escopo, count(*) FROM notas GROUP BY escopo
-- UNION ALL SELECT 'produtos', escopo, count(*) FROM produtos GROUP BY escopo;
