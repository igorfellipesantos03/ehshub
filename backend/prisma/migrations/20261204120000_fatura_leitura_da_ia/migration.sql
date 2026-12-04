-- Nas faturas do Protheus, emitente, número, valor e emissão passam a vir sempre
-- do documento de entrada (fonte oficial). O que a IA leu desses campos fica em
-- "leituraDaIa", só para conferência: diferença grande indica PDF anexado na nota
-- errada ou erro no Protheus.
ALTER TABLE "Fatura" ADD COLUMN "leituraDaIa" JSONB;

-- Faturas do Protheus já concluídas: guarda a leitura da IA e grava os valores do
-- Protheus. Campo editado à mão (diferente do que ficou salvo no fim da leitura,
-- em "originalData") é mantido, e a fatura conta como já conferida.
WITH base AS (
  SELECT f."id",
         NULLIF(btrim(f."fornecedorProtheus"), '') AS p_emitente,
         NULLIF(split_part(f."chaveProtheus", '|', 3), '') AS p_numero,
         CASE WHEN f."valorBrutoProtheus" > 0 THEN f."valorBrutoProtheus" END AS p_valor,
         CASE WHEN f."emissaoProtheus" ~ '^\d{4}-\d{2}-\d{2}$'
              THEN to_char(f."emissaoProtheus"::date, 'DD/MM/YYYY') END AS p_emissao,
         -- O que a IA leu: campo que já tinha sido completado pelo Protheus ela não leu.
         CASE WHEN 'emitente' = ANY(f."camposDoProtheus") THEN NULL ELSE f."emitente" END AS ia_emitente,
         CASE WHEN 'faturaNumber' = ANY(f."camposDoProtheus") THEN NULL ELSE f."faturaNumber" END AS ia_numero,
         CASE WHEN 'valorFatura' = ANY(f."camposDoProtheus") THEN 0 ELSE f."valorFatura" END AS ia_valor,
         CASE WHEN 'dataEmissao' = ANY(f."camposDoProtheus") THEN NULL ELSE f."dataEmissao" END AS ia_emissao,
         -- Editado à mão: valor atual diferente do salvo no fim da leitura.
         (f."originalData" IS NOT NULL
            AND (f."originalData"->>'emitente') IS DISTINCT FROM f."emitente") AS ed_emitente,
         (f."originalData" IS NOT NULL
            AND (f."originalData"->>'faturaNumber') IS DISTINCT FROM f."faturaNumber") AS ed_numero,
         (f."originalData" IS NOT NULL
            AND jsonb_typeof(f."originalData"->'valorFatura') = 'number'
            AND abs((f."originalData"->>'valorFatura')::float8 - f."valorFatura") >= 0.005) AS ed_valor,
         (f."originalData" IS NOT NULL
            AND (f."originalData"->>'dataEmissao') IS DISTINCT FROM f."dataEmissao") AS ed_emissao
    FROM "Fatura" f
   WHERE f."origem" = 'PROTHEUS' AND f."status" = 'CONCLUIDO'
),
novo AS (
  SELECT b.*,
         (NOT b.ed_emitente AND b.p_emitente IS NOT NULL) AS u_emitente,
         (NOT b.ed_numero AND b.p_numero IS NOT NULL) AS u_numero,
         (NOT b.ed_valor AND b.p_valor IS NOT NULL) AS u_valor,
         (NOT b.ed_emissao AND b.p_emissao IS NOT NULL) AS u_emissao,
         (b.ed_emitente OR b.ed_numero OR b.ed_valor OR b.ed_emissao) AS conferida
    FROM base b
)
UPDATE "Fatura" f
   SET "emitente"     = CASE WHEN n.u_emitente THEN n.p_emitente ELSE f."emitente" END,
       "faturaNumber" = CASE WHEN n.u_numero THEN n.p_numero ELSE f."faturaNumber" END,
       "valorFatura"  = CASE WHEN n.u_valor THEN n.p_valor ELSE f."valorFatura" END,
       "dataEmissao"  = CASE WHEN n.u_emissao THEN n.p_emissao ELSE f."dataEmissao" END,
       "camposDoProtheus" = array_remove(ARRAY[
           CASE WHEN n.u_emitente THEN 'emitente' END,
           CASE WHEN n.u_numero THEN 'faturaNumber' END,
           CASE WHEN n.u_valor THEN 'valorFatura' END,
           CASE WHEN n.u_emissao THEN 'dataEmissao' END
         ], NULL),
       "leituraDaIa" = CASE WHEN n.conferida THEN NULL ELSE jsonb_build_object(
           'emitente', n.ia_emitente,
           'faturaNumber', n.ia_numero,
           'valorFatura', n.ia_valor,
           'dataEmissao', n.ia_emissao) END,
       -- O "Redefinir" da tela volta para os valores do Protheus.
       "originalData" = CASE WHEN f."originalData" IS NULL THEN NULL ELSE f."originalData"
           || CASE WHEN n.u_emitente THEN jsonb_build_object('emitente', n.p_emitente) ELSE '{}'::jsonb END
           || CASE WHEN n.u_numero THEN jsonb_build_object('faturaNumber', n.p_numero) ELSE '{}'::jsonb END
           || CASE WHEN n.u_valor THEN jsonb_build_object('valorFatura', n.p_valor) ELSE '{}'::jsonb END
           || CASE WHEN n.u_emissao THEN jsonb_build_object('dataEmissao', n.p_emissao) ELSE '{}'::jsonb END
         END
  FROM novo n
 WHERE f."id" = n."id";
