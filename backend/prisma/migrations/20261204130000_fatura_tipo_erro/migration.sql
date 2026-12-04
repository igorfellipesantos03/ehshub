-- Tipo do erro de processamento, quando ele pede um tratamento próprio na tela.
-- Hoje só "PDF_COM_SENHA": o PDF está protegido e não dá para ler; reprocessar
-- o mesmo arquivo não adianta.
ALTER TABLE "Fatura" ADD COLUMN "tipoErro" TEXT;
