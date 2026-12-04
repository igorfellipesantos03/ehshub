import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import prisma from '../utils/prisma';
import { ENV } from '../config/env';
import { getIo } from '../socket';
import { STATUS_PROTHEUS, avisarProtheusEmBreve, avisoAoProtheus } from './protheusStatus';

const db = prisma as any;

interface ArquivoDaFatura {
  /** Caminho absoluto do PDF salvo em disco. */
  caminho: string;
  /** Nome com que o arquivo foi enviado (vai para o n8n como nome do anexo). */
  nomeOriginal: string;
  mimetype?: string;
}

interface DisparoN8n {
  faturaId: string;
  senderName: string;
  /** Token do link de coleta. O n8n não usa: faturas do Protheus mandam vazio. */
  linkToken?: string;
  arquivo: ArquivoDaFatura;
}

// Quantos envios ao webhook do n8n ficam abertos ao mesmo tempo. Quando o
// Protheus manda centenas de notas numa varredura, disparar tudo de uma vez
// derruba o webhook (timeouts em massa); em fila, cada envio leva segundos.
const ENVIOS_SIMULTANEOS = 3;
const TIMEOUT_DO_ENVIO_MS = 60000;

let enviosAbertos = 0;
const aguardando: (() => void)[] = [];

async function comVaga<T>(tarefa: () => Promise<T>): Promise<T> {
  if (enviosAbertos >= ENVIOS_SIMULTANEOS) await new Promise<void>((liberar) => aguardando.push(liberar));
  enviosAbertos++;
  try {
    return await tarefa();
  } finally {
    enviosAbertos--;
    aguardando.shift()?.();
  }
}

/**
 * Dispara o pipeline do n8n (OCR + TESS IA) para uma fatura já gravada com
 * status PROCESSANDO. Não espera o processamento: o resultado volta pelo
 * webhook /api/webhooks/faturas/processadas.
 *
 * Se o n8n recusar ou estiver fora do ar, a fatura vai para ERRO_PROCESSAMENTO
 * com o motivo, para não ficar "processando" para sempre, e o Protheus é
 * avisado ("4") para reenviá-la na próxima varredura.
 */
export function dispararPipelineN8n({ faturaId, senderName, linkToken = '', arquivo }: DisparoN8n) {
  void comVaga(async () => {
    const formData = new FormData();
    formData.append('faturaId', faturaId);
    formData.append('linkToken', linkToken);
    formData.append('senderName', senderName);
    formData.append('pdfFile', fs.createReadStream(arquivo.caminho), {
      filename: arquivo.nomeOriginal,
      contentType: arquivo.mimetype || 'application/pdf',
    });

    try {
      await axios.post(ENV.N8N_WEBHOOK_URL, formData, {
        headers: formData.getHeaders(),
        timeout: TIMEOUT_DO_ENVIO_MS,
      });
    } catch (err: any) {
      if (err.response) {
        console.error(`[n8n Response Error]:`, err.response.data);
      } else {
        console.error(`[n8n] Falha ao disparar o pipeline da fatura ${faturaId}:`, err.message);
      }
      await marcarFalhaNoEnvio(faturaId);
    }
  });
}

async function marcarFalhaNoEnvio(faturaId: string) {
  try {
    const fatura = await db.fatura.findUnique({ where: { id: faturaId }, select: { origem: true, status: true } });
    // O n8n pode ter recebido mesmo com timeout e já devolvido o resultado.
    if (!fatura || fatura.status !== 'PROCESSANDO') return;

    const faturaAtualizada = await db.fatura.update({
      where: { id: faturaId },
      data: {
        status: 'ERRO_PROCESSAMENTO',
        errorReason: 'Não foi possível iniciar o processamento da fatura (serviço de extração indisponível). Tente novamente em alguns instantes.',
        ...avisoAoProtheus(fatura, STATUS_PROTHEUS.FALHA),
      },
    });
    avisarProtheusEmBreve();
    getIo().emit('invoice_updated', faturaAtualizada);
  } catch (updateErr) {
    console.error(`[n8n] Não foi possível marcar a fatura ${faturaId} com erro:`, updateErr);
  }
}
