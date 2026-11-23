-- Gesso Fort — forma de pagamento dos documentos (campo "Espécie" do quadro
-- "Parcelas" na impressão de orçamentos e pedidos).
--
-- Rode UMA VEZ no SQL editor do Neon. Seguro de rodar mais de uma vez e não
-- altera nada do que já existe: os documentos antigos ficam com a forma de
-- pagamento em branco.
--
-- Enquanto esta coluna não existir, o sistema continua emitindo documentos
-- normalmente — só não guarda a forma de pagamento (api/notas.js).

ALTER TABLE notas ADD COLUMN IF NOT EXISTS forma_pgto TEXT NOT NULL DEFAULT '';
