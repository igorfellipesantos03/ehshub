-- Fornecedor do documento de entrada (SA2): emitente usado quando a IA não o lê da fatura.
ALTER TABLE "Fatura" ADD COLUMN "fornecedorProtheus" TEXT,
ADD COLUMN "cnpjFornecedorProtheus" TEXT;
