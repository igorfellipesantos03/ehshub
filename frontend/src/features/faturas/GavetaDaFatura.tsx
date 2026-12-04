'use client';

import type { ReactNode } from 'react';
import { Download, FileText, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { Gaveta } from '@/components/ui/Modal';
import { Botao } from '@/components/ui/Botao';
import { Aviso } from '@/components/ui/Feedback';
import { formatarDataEmissao, formatarDataHora, formatarMoeda } from '@/lib/formato';
import {
  GRUPOS_DE_DETALHE,
  camposVindosDoProtheus,
  dadosFaltando,
  divergenciasComProtheus,
  documentoProtheus,
  empresaDaFatura,
  enviadaEm,
  formatarConsumo,
  formatarDetalhe,
  localDaFatura,
  temDetalhamento,
  type Fatura,
} from './fatura';
import { foiLida, formatarEspera, podeReprocessar, type Situacao } from './processamento';
import { SeloDeOrigem, SeloDeSituacao } from './Selos';

interface GavetaDaFaturaProps {
  fatura: Fatura;
  situacao: Situacao;
  agora: Date;
  aoFechar: () => void;
  aoEditar: () => void;
  aoExcluir: () => void;
  aoBaixar: () => void;
  aoReprocessar: () => void;
  reprocessando?: boolean;
  erroAoReprocessar?: string | null;
}

export function GavetaDaFatura({
  fatura,
  situacao,
  agora,
  aoFechar,
  aoEditar,
  aoExcluir,
  aoBaixar,
  aoReprocessar,
  reprocessando = false,
  erroAoReprocessar = null,
}: GavetaDaFaturaProps) {
  const documento = documentoProtheus(fatura);
  const divergencias = divergenciasComProtheus(fatura);
  const faltando = dadosFaltando(fatura);
  const doProtheus = camposVindosDoProtheus(fatura);
  const lida = foiLida(situacao);

  return (
    <Gaveta
      titulo={empresaDaFatura(fatura) || 'Fatura'}
      descricao={localDaFatura(fatura) || 'Local não especificado'}
      aoFechar={aoFechar}
      faixa={
        <>
          <SeloDeSituacao situacao={situacao} />
          <SeloDeOrigem fatura={fatura} />
          {fatura.mesReferencia && <span className="text-xs text-muted">Referência {fatura.mesReferencia}</span>}
        </>
      }
      rodape={
        <>
          <Botao variante="alerta" icone={Trash2} onClick={aoExcluir} className="mr-auto">
            Excluir
          </Botao>
          {fatura.filePath && (
            <Botao icone={Download} onClick={aoBaixar}>
              Baixar arquivo
            </Botao>
          )}
          {podeReprocessar(fatura, situacao) && (
            <Botao icone={RefreshCw} onClick={aoReprocessar} carregando={reprocessando}>
              Reprocessar
            </Botao>
          )}
          <Botao variante="primario" icone={Pencil} onClick={aoEditar}>
            Editar
          </Botao>
        </>
      }
    >
      <div className="space-y-6">
        <AvisoDaSituacao fatura={fatura} situacao={situacao} agora={agora} />

        {erroAoReprocessar && <Aviso tipo="erro">{erroAoReprocessar}</Aviso>}

        {faltando.length > 0 && (
          <Aviso tipo="alerta">
            Alguns dados não foram lidos do arquivo. Clique em Editar e preencha:
            {'\n'}
            {faltando.map((campo) => `• ${campo}`).join('\n')}
          </Aviso>
        )}

        {divergencias.length > 0 && (
          <Aviso tipo="alerta">
            Confira esta fatura. Depois de conferir, salve pelo Editar para tirá-la da lista.
            {'\n'}
            {divergencias.map((texto) => `• ${texto}`).join('\n')}
          </Aviso>
        )}

        {lida && (
          <div className="grid grid-cols-2 overflow-hidden rounded-card border border-hairline">
            <div className="bg-deep/60 px-4 py-3">
              <p className="eyebrow">Valor da fatura</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-white">{formatarMoeda(fatura.valorFatura)}</p>
            </div>
            <div className="border-l border-hairline bg-deep/60 px-4 py-3">
              <p className="eyebrow">Consumo total</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-white">{formatarConsumo(fatura.consumoKwh)}</p>
            </div>
          </div>
        )}

        <Secao titulo="Fatura" nota={doProtheus.length > 0 ? `Do Protheus: ${listarCampos(doProtheus)}` : undefined}>
          <Dado rotulo="Emitente" largo>
            {fatura.emitente || '—'}
          </Dado>
          <Dado rotulo="Nº da fatura">
            <span className="font-mono">{fatura.faturaNumber || '—'}</span>
          </Dado>
          <Dado rotulo="Data de emissão">{formatarDataEmissao(fatura.dataEmissao)}</Dado>
        </Secao>

        {temDetalhamento(fatura) &&
          GRUPOS_DE_DETALHE.map((grupo) => (
            <Secao key={grupo.titulo} titulo={grupo.titulo}>
              {grupo.campos.map(({ campo, rotulo, tipo }) => (
                <Dado key={campo} rotulo={rotulo}>
                  {formatarDetalhe(fatura[campo], tipo)}
                </Dado>
              ))}
            </Secao>
          ))}

        {fatura.origem === 'PROTHEUS' && (
          <Secao titulo="Documento de entrada no Protheus">
            <Dado rotulo="Documento / série">
              <span className="font-mono">
                {documento?.documento || '—'}
                {documento?.serie ? ` / ${documento.serie}` : ''}
              </span>
            </Dado>
            <Dado rotulo="Fornecedor" largo>
              {fatura.fornecedorProtheus || '—'}
              {fatura.cnpjFornecedorProtheus && (
                <span className="ml-2 font-mono text-xs text-muted">{formatarCnpj(fatura.cnpjFornecedorProtheus)}</span>
              )}
            </Dado>
            <Dado rotulo="Código / loja">
              <span className="font-mono">{documento ? `${documento.fornecedor} / ${documento.loja}` : '—'}</span>
            </Dado>
            <Dado rotulo="Filial">{documento?.filial || '—'}</Dado>
            <Dado rotulo="Incluído por">{fatura.usuarioProtheus || '—'}</Dado>
            <Dado rotulo="Valor bruto">
              {fatura.valorBrutoProtheus !== null && fatura.valorBrutoProtheus !== undefined
                ? formatarMoeda(fatura.valorBrutoProtheus)
                : '—'}
            </Dado>
            <Dado rotulo="Emissão">{formatarDataEmissao(fatura.emissaoProtheus ?? null)}</Dado>
          </Secao>
        )}

        <Secao titulo="Recebimento">
          <Dado rotulo="Enviada por">{fatura.senderName}</Dado>
          <Dado rotulo="Recebida em">
            <span className="tabular-nums">{formatarDataHora(fatura.createdAt)}</span>
          </Dado>
          <Dado rotulo="Arquivo" largo>
            {fatura.filePath ? (
              <button
                type="button"
                onClick={aoBaixar}
                className="group inline-flex max-w-full items-center gap-2 text-left text-tech-100 hover:underline"
              >
                <FileText className="h-4 w-4 shrink-0 text-muted group-hover:text-tech" aria-hidden="true" />
                <span className="truncate">{fatura.xmlFileName || 'Arquivo anexado'}</span>
              </button>
            ) : (
              '—'
            )}
          </Dado>
        </Secao>
      </div>
    </Gaveta>
  );
}

function AvisoDaSituacao({ fatura, situacao, agora }: { fatura: Fatura; situacao: Situacao; agora: Date }) {
  switch (situacao) {
    case 'erro':
      return (
        <Aviso tipo="erro">
          {fatura.errorReason || 'Falha no processamento desta fatura.'}
          {fatura.origem === 'PROTHEUS' && `\n${situacaoDasTentativas(fatura.tentativas ?? 0)}`}
        </Aviso>
      );
    case 'comSenha':
      return (
        <Aviso tipo="erro">
          O PDF desta fatura está protegido por senha e não pôde ser lido. Reprocessar não adianta: peça o arquivo sem
          senha ao fornecedor e troque o anexo no Protheus, ou preencha os dados pelo Editar.
        </Aviso>
      );
    case 'parada':
      return (
        <Aviso tipo="erro">
          O processamento começou há {formatarEspera(fatura.processamentoIniciadoEm as string, agora)} e não terminou.
          Confira a execução no n8n.
        </Aviso>
      );
    case 'filaParada':
      return <Aviso tipo="erro">A fila do n8n não anda. Confira se o fluxo de processamento está ativo.</Aviso>;
    case 'processando':
      return (
        <Aviso>
          Sendo lida pela IA há {formatarEspera(fatura.processamentoIniciadoEm as string, agora)}. Os dados aparecem
          aqui assim que terminar.
        </Aviso>
      );
    case 'naFila':
      return (
        <Aviso>
          Aguardando na fila de processamento há {formatarEspera(enviadaEm(fatura), agora)}.
        </Aviso>
      );
    default:
      return null;
  }
}

function Secao({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 flex items-baseline justify-between gap-3 border-b border-hairline pb-2 text-[13px] font-bold text-white">
        {titulo}
        {nota && <span className="text-xs font-normal text-muted">{nota}</span>}
      </h3>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3.5">{children}</dl>
    </section>
  );
}

function Dado({ rotulo, children, largo = false }: { rotulo: string; children: ReactNode; largo?: boolean }) {
  return (
    <div className={`min-w-0 ${largo ? 'col-span-2' : ''}`}>
      <dt className="eyebrow">{rotulo}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-graphite">{children}</dd>
    </div>
  );
}

// ['emitente', 'número', 'valor'] → "emitente, número e valor"
const listarCampos = (campos: string[]) =>
  campos.length > 1 ? `${campos.slice(0, -1).join(', ')} e ${campos[campos.length - 1]}` : campos.join('');

// 12345678000190 → 12.345.678/0001-90 (CPF ou valor fora do padrão ficam como vieram).
const formatarCnpj = (cnpj: string) =>
  /^\d{14}$/.test(cnpj) ? cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : cnpj;

// O Protheus reenvia a fatura com erro (F1_UEHSINT = 4) a cada varredura.
const situacaoDasTentativas = (tentativas: number) =>
  `${tentativas > 1 ? `Já foram ${tentativas} tentativas. ` : ''}O Protheus reenvia esta fatura na próxima varredura; ` +
  'se o erro se repetir, corrija a causa e use o Reprocessar.';
