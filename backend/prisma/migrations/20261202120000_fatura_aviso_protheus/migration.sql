-- Aviso do resultado ao Protheus e campos completados com o documento de entrada:
-- - statusProtheus: valor do F1_UEHSINT que o EHS HUB quer gravar no Protheus
--   (1 = em andamento, 2 = extraída com sucesso, 4 = falha, tentar de novo);
--   statusProtheusPendente fica true até o Protheus confirmar o aviso;
-- - camposDoProtheus: campos que a IA não leu e vieram do documento de entrada.
ALTER TABLE "Fatura" ADD COLUMN "statusProtheus" TEXT,
ADD COLUMN "statusProtheusPendente" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "camposDoProtheus" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Faturas do Protheus já recebidas: o EHS HUB avisa o resultado atual, porque no
-- Protheus o F1_UEHSINT ainda está com o significado antigo ("1" = enviada).
UPDATE "Fatura"
   SET "statusProtheus" = CASE "status" WHEN 'CONCLUIDO' THEN '2' WHEN 'ERRO_PROCESSAMENTO' THEN '4' ELSE '1' END,
       "statusProtheusPendente" = "status" IN ('CONCLUIDO', 'ERRO_PROCESSAMENTO')
 WHERE "origem" = 'PROTHEUS';
