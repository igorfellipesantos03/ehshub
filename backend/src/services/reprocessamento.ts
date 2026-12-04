import fs from 'fs';
import path from 'path';
import prisma from '../utils/prisma';
import { UPLOADS_DIR } from '../config/multer';
import { getIo } from '../socket';
import { dispararPipelineN8n } from './n8nPipeline';
import { STATUS_PROTHEUS, avisarProtheusEmBreve, avisoAoProtheus, enviarStatusPendentes } from './protheusStatus';

const db = prisma as any;

/** Fatura parada (na fila ou no meio do pipeline) por mais que isso vira erro. */
export const HORAS_PARA_ESGOTAR = 2;

const MS_PARA_ESGOTAR = HORAS_PARA_ESGOTAR * 60 * 60 * 1000;

const emitir = (evento: string, dados: unknown) => {
  try {
    getIo().emit(evento, dados);
  } catch (e) {
    console.error('Socket emit error:', e);
  }
};

/**
 * Manda de novo ao n8n uma fatura que deu erro ou ficou presa, usando o PDF já
 * salvo, e avisa o Protheus que ela voltou para "em andamento". Devolve null
 * quando o arquivo não está mais em disco.
 */
export async function reprocessarFatura(fatura: any) {
  const caminho = fatura.filePath ? path.join(UPLOADS_DIR, fatura.filePath) : null;
  if (!caminho || !fs.existsSync(caminho)) return null;

  const atualizada = await db.fatura.update({
    where: { id: fatura.id },
    data: {
      status: 'PROCESSANDO',
      progress: 5,
      errorReason: null,
      tipoErro: null,
      processamentoIniciadoEm: null,
      ultimoEnvioEm: new Date(),
      tentativas: (fatura.tentativas ?? 0) + 1,
      ...avisoAoProtheus(fatura, STATUS_PROTHEUS.EM_ANDAMENTO),
    },
    include: { link: true },
  });
  emitir('invoice_updated', atualizada);
  avisarProtheusEmBreve();

  dispararPipelineN8n({
    faturaId: atualizada.id,
    senderName: atualizada.senderName,
    linkToken: atualizada.link?.token || '',
    arquivo: { caminho, nomeOriginal: atualizada.xmlFileName || atualizada.filePath, mimetype: 'application/pdf' },
  });

  return atualizada;
}

async function marcarComoEsgotadas(ids: string[], motivo: string) {
  if (ids.length === 0) return;

  await db.fatura.updateMany({
    where: { id: { in: ids }, status: 'PROCESSANDO' },
    data: { status: 'ERRO_PROCESSAMENTO', errorReason: motivo },
  });
  // No Protheus vira "4": a próxima varredura reenvia.
  await db.fatura.updateMany({
    where: { id: { in: ids }, origem: 'PROTHEUS', status: 'ERRO_PROCESSAMENTO' },
    data: avisoAoProtheus({ origem: 'PROTHEUS' }, STATUS_PROTHEUS.FALHA),
  });

  const atualizadas = await db.fatura.findMany({ where: { id: { in: ids } }, include: { link: true } });
  for (const fatura of atualizadas) emitir('invoice_updated', fatura);
  avisarProtheusEmBreve();
}

/**
 * Faturas presas viram erro (e "4" no Protheus, que reenvia na próxima
 * varredura), sem ninguém mexer no banco:
 * - começaram a ser processadas há mais de 2 h e não terminaram;
 * - estão na fila há mais de 2 h e nenhuma fatura saiu da fila nesse tempo
 *   (a fila em si está parada: fila longa andando não conta).
 */
export async function encerrarFaturasPresas(agora = new Date()) {
  const limite = new Date(agora.getTime() - MS_PARA_ESGOTAR);

  const travadas = await db.fatura.findMany({
    where: { status: 'PROCESSANDO', processamentoIniciadoEm: { lt: limite } },
    select: { id: true },
  });
  await marcarComoEsgotadas(
    travadas.map((f: { id: string }) => f.id),
    `Tempo esgotado: o processamento começou há mais de ${HORAS_PARA_ESGOTAR} h e não terminou.`,
  );

  const ultimaSaida = await db.fatura.aggregate({ _max: { processamentoIniciadoEm: true } });
  const filaAndou = ultimaSaida._max.processamentoIniciadoEm && ultimaSaida._max.processamentoIniciadoEm >= limite;

  let paradasNaFila: { id: string }[] = [];
  if (!filaAndou) {
    paradasNaFila = await db.fatura.findMany({
      where: {
        status: 'PROCESSANDO',
        processamentoIniciadoEm: null,
        OR: [{ ultimoEnvioEm: { lt: limite } }, { ultimoEnvioEm: null, createdAt: { lt: limite } }],
      },
      select: { id: true },
    });
    await marcarComoEsgotadas(
      paradasNaFila.map((f) => f.id),
      `Tempo esgotado: a fila de processamento ficou parada por mais de ${HORAS_PARA_ESGOTAR} h.`,
    );
  }

  const total = travadas.length + paradasNaFila.length;
  if (total > 0) {
    console.log(
      `[Reprocessamento] ${total} fatura(s) presa(s) marcada(s) com erro ` +
        `(${travadas.length} no meio do pipeline, ${paradasNaFila.length} na fila).`,
    );
  }
}

/**
 * A cada 10 minutos (e logo ao subir o servidor): marca as faturas presas e
 * reenvia ao Protheus os avisos de status que ainda não foram confirmados.
 */
export function agendarManutencaoDoProcessamento() {
  const executar = async () => {
    try {
      await encerrarFaturasPresas();
    } catch (err) {
      console.error('[Reprocessamento] Falha ao conferir faturas presas:', err);
    }
    await enviarStatusPendentes();
  };
  void executar();
  return setInterval(() => void executar(), 10 * 60 * 1000);
}
