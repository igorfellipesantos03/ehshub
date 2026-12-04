import axios from 'axios';
import prisma from '../utils/prisma';
import { ENV } from '../config/env';

const db = prisma as any;

/**
 * Valores do F1_UEHSINT que o EHS HUB grava no Protheus. Os demais (branco,
 * 3 = sem anexo, R = recusada) são do próprio Protheus.
 */
export const STATUS_PROTHEUS = {
  EM_ANDAMENTO: '1',
  SUCESSO: '2',
  FALHA: '4',
} as const;

export type StatusProtheus = (typeof STATUS_PROTHEUS)[keyof typeof STATUS_PROTHEUS];

const TAM_LOTE = 100;

/**
 * Campos para gravar junto com a mudança de status da fatura: o aviso fica
 * pendente até o Protheus confirmar. Faturas do link de coleta não têm nota.
 */
export const avisoAoProtheus = (fatura: { origem?: string | null }, status: StatusProtheus) =>
  fatura.origem === 'PROTHEUS' ? { statusProtheus: status, statusProtheusPendente: true } : {};

// ── Token OAuth2 do usuário de serviço (reaproveitado até perto de expirar) ──
let token: { valor: string; expiraEm: number } | null = null;

async function obterToken() {
  if (token && token.expiraEm > Date.now()) return token.valor;

  const { data } = await axios.post(
    `${ENV.PROTHEUS_REST_URL}/api/oauth2/v1/token?grant_type=password`,
    new URLSearchParams({ username: ENV.PROTHEUS_EHS_USER, password: ENV.PROTHEUS_EHS_PASSWORD }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: ENV.PROTHEUS_TIMEOUT_MS },
  );
  if (!data?.access_token) throw new Error('Protheus respondeu sem access_token');

  const segundos = Number(data.expires_in) || 3600;
  token = { valor: data.access_token, expiraEm: Date.now() + Math.max(segundos - 60, 30) * 1000 };
  return token.valor;
}

interface DocumentoDoAviso {
  id: string;
  statusProtheus: StatusProtheus;
  empresa: string;
  filial: string;
  documento: string;
  serie: string;
  fornecedor: string;
  loja: string;
}

async function enviarLote(empresa: string, filial: string, lote: DocumentoDoAviso[], tentarDeNovo = true) {
  const corpo = {
    documentos: lote.map(({ filial: fil, documento, serie, fornecedor, loja, statusProtheus }) => ({
      filial: fil,
      documento,
      serie,
      fornecedor,
      loja,
      status: statusProtheus,
    })),
  };

  try {
    const { data } = await axios.put(`${ENV.PROTHEUS_REST_URL}/ehshub/faturas/status`, corpo, {
      headers: { Authorization: `Bearer ${await obterToken()}`, tenantId: `${empresa},${filial}` },
      timeout: ENV.PROTHEUS_TIMEOUT_MS,
    });

    const resultados: { ok?: boolean; motivo?: string }[] = Array.isArray(data?.documentos) ? data.documentos : [];
    if (resultados.length !== lote.length) {
      console.error(`[Protheus] Aviso de status: resposta com ${resultados.length} documento(s) para ${lote.length} enviados.`);
      return;
    }

    for (const [i, doc] of lote.entries()) {
      if (!resultados[i]?.ok) {
        console.warn(
          `[Protheus] Status ${doc.statusProtheus} não gravado na nota ${doc.documento}/${doc.serie}: ${resultados[i]?.motivo || 'sem motivo'}`,
        );
        continue;
      }
      // Só baixa a pendência se o status não mudou enquanto o aviso ia (ex.: reprocessada).
      await db.fatura.updateMany({
        where: { id: doc.id, statusProtheus: doc.statusProtheus },
        data: { statusProtheusPendente: false },
      });
    }
  } catch (err: any) {
    if (err.response?.status === 401 && tentarDeNovo) {
      token = null; // token expirado ou revogado: pede outro uma vez
      return enviarLote(empresa, filial, lote, false);
    }
    console.error(
      `[Protheus] Falha ao avisar o status de ${lote.length} nota(s) da empresa ${empresa} filial ${filial}:`,
      err.response?.status ?? err.code ?? err.message,
    );
  }
}

let emExecucao = false;
let repetir = false;
let avisouSemCredencial = false;

/**
 * Envia ao Protheus os status pendentes, em lotes por empresa/filial (o
 * tenantId do REST escolhe a empresa). O que falhar continua pendente e vai na
 * próxima rodada.
 */
export async function enviarStatusPendentes(): Promise<void> {
  if (emExecucao) {
    repetir = true; // chegaram avisos novos durante a rodada: roda de novo no fim
    return;
  }
  if (!ENV.PROTHEUS_EHS_USER || !ENV.PROTHEUS_EHS_PASSWORD) {
    if (!avisouSemCredencial) {
      console.warn('[Protheus] PROTHEUS_EHS_USER/PROTHEUS_EHS_PASSWORD não definidos: status ficam pendentes no EHS HUB.');
      avisouSemCredencial = true;
    }
    return;
  }

  emExecucao = true;
  try {
    const pendentes = await db.fatura.findMany({
      where: { origem: 'PROTHEUS', statusProtheusPendente: true, chaveProtheus: { not: null }, statusProtheus: { not: null } },
      select: { id: true, chaveProtheus: true, statusProtheus: true },
      take: 1000,
    });

    const grupos = new Map<string, DocumentoDoAviso[]>();
    for (const fatura of pendentes) {
      const [empresa = '', filial = '', documento = '', serie = '', fornecedor = '', loja = ''] = String(
        fatura.chaveProtheus,
      ).split('|');
      const chave = `${empresa}|${filial}`;
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave)!.push({
        id: fatura.id,
        statusProtheus: fatura.statusProtheus,
        empresa,
        filial,
        documento,
        serie,
        fornecedor,
        loja,
      });
    }

    for (const documentos of grupos.values()) {
      const { empresa, filial } = documentos[0]!;
      for (let i = 0; i < documentos.length; i += TAM_LOTE) {
        await enviarLote(empresa, filial, documentos.slice(i, i + TAM_LOTE));
      }
    }
  } catch (err) {
    console.error('[Protheus] Falha ao enviar os status pendentes:', err);
  } finally {
    emExecucao = false;
  }

  if (repetir) {
    repetir = false;
    return enviarStatusPendentes();
  }
}

let agendado: NodeJS.Timeout | null = null;

/** Junta os avisos de vários callbacks seguidos numa rodada só, alguns segundos depois. */
export function avisarProtheusEmBreve() {
  if (agendado) return;
  agendado = setTimeout(() => {
    agendado = null;
    void enviarStatusPendentes();
  }, 3000);
}
