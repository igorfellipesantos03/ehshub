-- 1) Fornecedor vazio: um lote da empresa 44 chegou do Protheus sem A2_NOME/A2_CGC
-- (fonte ainda não recompilada) e ficou sem emitente. O mesmo fornecedor
-- (empresa + código + loja) já veio com nome em outras faturas: usa o mais recente.
-- Só preenche o que está vazio; emitente só nas concluídas e sem valor.
WITH conhecido AS (
  SELECT DISTINCT ON (emp, forn, loja) emp, forn, loja, nome, cnpj
    FROM (SELECT split_part("chaveProtheus", '|', 1) AS emp,
                 split_part("chaveProtheus", '|', 5) AS forn,
                 split_part("chaveProtheus", '|', 6) AS loja,
                 btrim("fornecedorProtheus") AS nome,
                 NULLIF(btrim("cnpjFornecedorProtheus"), '') AS cnpj,
                 "createdAt"
            FROM "Fatura"
           WHERE "origem" = 'PROTHEUS' AND NULLIF(btrim("fornecedorProtheus"), '') IS NOT NULL) x
   ORDER BY emp, forn, loja, "createdAt" DESC
),
alvo AS (
  SELECT f."id", c.nome, c.cnpj,
         (f."status" = 'CONCLUIDO' AND NULLIF(btrim(f."emitente"), '') IS NULL) AS preenche_emitente
    FROM "Fatura" f
    JOIN conhecido c
      ON split_part(f."chaveProtheus", '|', 1) = c.emp
     AND split_part(f."chaveProtheus", '|', 5) = c.forn
     AND split_part(f."chaveProtheus", '|', 6) = c.loja
   WHERE f."origem" = 'PROTHEUS' AND NULLIF(btrim(f."fornecedorProtheus"), '') IS NULL
)
UPDATE "Fatura" f
   SET "fornecedorProtheus" = a.nome,
       "cnpjFornecedorProtheus" = COALESCE(NULLIF(btrim(f."cnpjFornecedorProtheus"), ''), a.cnpj),
       "emitente" = CASE WHEN a.preenche_emitente THEN a.nome ELSE f."emitente" END,
       "camposDoProtheus" = CASE WHEN a.preenche_emitente AND NOT ('emitente' = ANY(f."camposDoProtheus"))
                                 THEN array_append(f."camposDoProtheus", 'emitente')
                                 ELSE f."camposDoProtheus" END,
       -- O "Redefinir" da tela volta para o nome do Protheus.
       "originalData" = CASE WHEN a.preenche_emitente AND f."originalData" IS NOT NULL
                             THEN f."originalData" || jsonb_build_object('emitente', a.nome)
                             ELSE f."originalData" END
  FROM alvo a
 WHERE f."id" = a."id";

-- 2) Consumo zerado: nestas faturas a leitura anterior é igual à atual e o consumo
-- impresso é 0 kWh (conferido no texto do PDF em 04/12/2026). A IA devolvia vazio,
-- o n8n virava 0 e o EHS HUB virava nulo, e a fatura aparecia como Incompleta.
UPDATE "Fatura"
   SET "consumoKwh" = 0
 WHERE "consumoKwh" IS NULL
   AND "id" IN (
  'a82a4239-3bc8-47e5-a995-983bcd6eacfb',
  'd7f15bd9-6580-4dba-8a4f-6aa167e152cf',
  'e1fa65e0-f670-4359-b095-6bbd1a29d591',
  '7b147a06-db74-41cd-90f4-ab760490ac2e',
  '225c99a1-97fc-4f1f-95b6-76826894017d',
  '27b7c7f0-360b-47d9-ad5b-77870b13eda8',
  '4e07deaf-4e3c-4e72-a1d2-ce5da078f4dd',
  '92ffd54b-2aee-44c7-8c01-a71d30094aa5',
  '1a9db32c-d296-4567-97be-9d4076b4765c',
  'd0eff0eb-98f6-4534-ad82-56c2b69d04d6',
  'f037a774-1a85-4e60-8af6-9bba559f08ee',
  '00a41c1b-eb7c-409c-adc3-151cb14ead47',
  'bef7b7d6-5eba-4462-9bfc-8655ca5f519e',
  '9c5c543d-783a-41ea-8116-a55477e72e3f',
  '3b2228fa-db1e-4cc5-aefa-8f0806ccab19',
  '1cdc57f7-0124-4a86-b1e9-e4ffa077a2f5',
  'eed6b281-e041-496b-9e56-e85f346da95d',
  '8dbc6fa0-3423-403c-878b-20d67f99336a',
  '30f11872-4819-4a6c-914f-7cfba001c3d7',
  '7d0c5e0c-e1bd-429b-80e5-e3c91cc723d0',
  'decf6b14-174a-48be-a64a-b8049fa1189b',
  '9ed2a713-a9f1-4a18-aec4-b5d9dd150ba5',
  '76698a84-d107-44a4-b414-fc4fc27e1ebf',
  'bc255a20-c938-4db7-a9e5-b51e2c624cb7',
  '19811067-f0b9-4ebb-bde3-c72233fef635',
  '3ac9809b-15f5-4373-a3d9-1133ee0f1a3f',
  '846b570e-0c86-4b83-a95c-097697567100',
  'e6bf3240-4b14-412f-8331-e9ca591cafd0',
  'e2e8338c-3bb2-4685-a366-1e1762eb1909',
  'c5b5460d-87f2-4ba8-934f-dc3b7e996013',
  'fa3d0ce8-830c-4f4f-a847-849e938d211e',
  '140b0e2f-3a89-4d50-b27b-27a8f1376a6a',
  'af65a376-5e33-4155-811d-405dc133d96b',
  '3d8f2b28-c586-40a4-a4de-6596e578ebcc',
  '285cdc5c-4816-41fb-a367-e4a39a1fa11f',
  '56d766f8-6afc-47fb-b80b-56e9800b7115',
  'c6d9a43e-a904-444c-bf0b-d0b2536791f3',
  '63ce433c-3c00-49ee-9a02-cd7deb178111'
);
