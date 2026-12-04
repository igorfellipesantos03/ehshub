-- Ciclo de reenvio com o Protheus: quantas vezes a fatura foi mandada ao n8n
-- e quando foi o último envio (a espera na fila conta a partir dele).
ALTER TABLE "Fatura" ADD COLUMN "tentativas" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "ultimoEnvioEm" TIMESTAMP(3);

-- Toda fatura que passou pelo pipeline já foi enviada uma vez.
UPDATE "Fatura" SET "tentativas" = 1, "ultimoEnvioEm" = "createdAt" WHERE "status" <> 'MANUAL';
