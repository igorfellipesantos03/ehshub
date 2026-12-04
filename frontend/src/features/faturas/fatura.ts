import { formatarMoeda, formatarNumero } from '@/lib/formato';

// Fatura como vem do backend.
export interface Fatura {
  id: string;
  senderName: string;
  emitente: string | null;
  local: string | null;
  empresa: string | null;
  faturaNumber: string | null;
  valorFatura: number;
  consumoKwh: number | null;
  dataEmissao: string | null;
  numeroUc: string | null;
  mesReferencia: string | null;
  diasFaturados: number | null;
  consumoPontaKwh: number | null;
  consumoForaPontaKwh: number | null;
  demandaContratadaKw: number | null;
  demandaPontaKw: number | null;
  demandaForaPontaKw: number | null;
  demandaFaturadaKw: number | null;
  multaUltrapassagem: number | null;
  reativoExcedente: number | null;
  xmlFileName: string | null;
  filePath: string | null;
  linkId: string | null;
  originalData?: Partial<Record<keyof Fatura, unknown>> | null;
  status: 'PROCESSANDO' | 'CONCLUIDO' | 'ERRO_PROCESSAMENTO' | 'MANUAL';
  errorReason?: string | null;
  // Erro que pede tratamento próprio (hoje só "PDF_COM_SENHA").
  tipoErro?: string | null;
  // Quando o n8n tirou a fatura da fila. Nulo enquanto ela espera no RabbitMQ.
  processamentoIniciadoEm?: string | null;
  // Envios ao n8n neste ciclo e quando foi o último (a espera na fila conta dele).
  tentativas?: number;
  ultimoEnvioEm?: string | null;
  // Campos gravados com o valor do documento de entrada do Protheus (fonte oficial).
  camposDoProtheus?: string[];
  // O que a IA leu do PDF nesses campos, só para conferência. Nulo depois que
  // alguém confere a fatura e salva pelo Editar.
  leituraDaIa?: LeituraDaIa | null;
  origem: OrigemDaFatura;
  // Só nas faturas do Protheus: empresa|filial|documento|serie|fornecedor|loja
  chaveProtheus?: string | null;
  valorBrutoProtheus?: number | null;
  emissaoProtheus?: string | null; // AAAA-MM-DD
  usuarioProtheus?: string | null;
  // Fornecedor do documento de entrada (SA2): emitente de reserva quando a IA não o lê.
  fornecedorProtheus?: string | null;
  cnpjFornecedorProtheus?: string | null;
  createdAt: string;
  // Faturas vindas do Protheus não têm link de coleta.
  link?: {
    id: string;
    token: string;
    empresa: string;
    filial: string | null;
    expiresAt: string;
    isUsed: boolean;
    createdAt: string;
  } | null;
}

export type OrigemDaFatura = 'LINK' | 'PROTHEUS';

export interface LeituraDaIa {
  emitente: string | null;
  faturaNumber: string | null;
  valorFatura: number;
  dataEmissao: string | null;
}

export const ROTULOS_DE_ORIGEM: Record<OrigemDaFatura, string> = {
  LINK: 'Link de coleta',
  PROTHEUS: 'Protheus',
};

/** Desde quando a fatura espera na fila: o último envio ao n8n (reprocessar volta para o fim). */
export const enviadaEm = (fatura: Fatura) => fatura.ultimoEnvioEm || fatura.createdAt;

export const empresaDaFatura = (fatura: Fatura) => fatura.empresa || fatura.link?.empresa || '';
export const localDaFatura = (fatura: Fatura) => fatura.local || fatura.link?.filial || '';

// Texto em que a busca da lista procura, sem acento e em minúsculas.
export const normalizarBusca = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const textoDeBusca = (fatura: Fatura) =>
  normalizarBusca(
    [
      empresaDaFatura(fatura),
      localDaFatura(fatura),
      fatura.emitente,
      fatura.faturaNumber,
      fatura.numeroUc,
      fatura.mesReferencia,
      fatura.xmlFileName,
      fatura.senderName,
      fatura.chaveProtheus?.split('|')[2], // nº do documento de entrada
    ]
      .filter(Boolean)
      .join(' '),
  );

// Documento de entrada do Protheus, lido da chave gravada no envio.
export const documentoProtheus = (fatura: Fatura) => {
  if (!fatura.chaveProtheus) return null;
  const [empresa, filial, documento, serie, fornecedor, loja] = fatura.chaveProtheus.split('|');
  return { empresa, filial, documento, serie, fornecedor, loja };
};

export const formatarConsumo = (kwh: number | null) => (kwh ? `${formatarNumero(kwh)} kWh` : '—');

// A emissão chega como AAAA-MM-DD (XML) ou DD/MM/AAAA (extraída pela IA).
// Devolve sempre AAAA-MM-DD, que é o formato dos filtros de data.
export const emissaoIso = (data: string | null) => {
  if (!data) return null;
  const iso = data.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const br = data.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null;
};

// Campos de detalhamento extraídos pela IA. São opcionais: nem toda fatura
// traz demanda, ponta/fora de ponta etc.
export type TipoDeDetalhe = 'texto' | 'inteiro' | 'kwh' | 'kw' | 'moeda';

export interface CampoDeDetalhe {
  campo: keyof Fatura;
  rotulo: string;
  tipo: TipoDeDetalhe;
}

export const GRUPOS_DE_DETALHE: { titulo: string; campos: CampoDeDetalhe[] }[] = [
  {
    titulo: 'Identificação',
    campos: [
      { campo: 'numeroUc', rotulo: 'Nº da unidade consumidora', tipo: 'texto' },
      { campo: 'mesReferencia', rotulo: 'Mês de referência', tipo: 'texto' },
      { campo: 'diasFaturados', rotulo: 'Dias faturados', tipo: 'inteiro' },
    ],
  },
  {
    titulo: 'Consumo',
    campos: [
      { campo: 'consumoPontaKwh', rotulo: 'Consumo ponta (kWh)', tipo: 'kwh' },
      { campo: 'consumoForaPontaKwh', rotulo: 'Consumo fora de ponta (kWh)', tipo: 'kwh' },
    ],
  },
  {
    titulo: 'Demanda',
    campos: [
      { campo: 'demandaContratadaKw', rotulo: 'Contratada (kW)', tipo: 'kw' },
      { campo: 'demandaFaturadaKw', rotulo: 'Faturada (kW)', tipo: 'kw' },
      { campo: 'demandaPontaKw', rotulo: 'Registrada ponta (kW)', tipo: 'kw' },
      { campo: 'demandaForaPontaKw', rotulo: 'Registrada fora de ponta (kW)', tipo: 'kw' },
    ],
  },
  {
    titulo: 'Cobranças adicionais',
    campos: [
      { campo: 'multaUltrapassagem', rotulo: 'Multa por ultrapassagem (R$)', tipo: 'moeda' },
      { campo: 'reativoExcedente', rotulo: 'Reativo excedente (R$)', tipo: 'moeda' },
    ],
  },
];

export const CAMPOS_DE_DETALHE = GRUPOS_DE_DETALHE.flatMap((grupo) => grupo.campos);

const preenchido = (valor: unknown) => valor !== null && valor !== undefined && valor !== '';

export const temDetalhamento = (fatura: Fatura) => CAMPOS_DE_DETALHE.some(({ campo }) => preenchido(fatura[campo]));

export const formatarDetalhe = (valor: unknown, tipo: TipoDeDetalhe) => {
  if (!preenchido(valor)) return '—';
  if (tipo === 'texto') return String(valor);
  if (tipo === 'moeda') return formatarMoeda(Number(valor));
  const numero = formatarNumero(Number(valor));
  if (tipo === 'kwh') return `${numero} kWh`;
  if (tipo === 'kw') return `${numero} kW`;
  return numero;
};

const formatarEmissaoIso = (iso: string) => iso.split('-').reverse().join('/');

const textoVazio = (valor: string | null) => !valor || !valor.trim();

/**
 * Dados principais que ficaram sem valor depois da leitura (a IA não achou, o
 * arquivo não trazia e o Protheus não tinha). Nada disso trava o processamento:
 * quem confere completa pelo "Editar".
 */
export const dadosFaltando = (fatura: Fatura) => {
  const faltando: string[] = [];
  if (fatura.status !== 'CONCLUIDO' && fatura.status !== 'MANUAL') return faltando;

  if (textoVazio(fatura.emitente)) faltando.push('Emitente');
  if (textoVazio(fatura.faturaNumber)) faltando.push('Número da fatura');
  if (!(fatura.valorFatura > 0)) faltando.push('Valor');
  if (textoVazio(fatura.dataEmissao)) faltando.push('Data de emissão');
  // 0 vale: é fatura com consumo zerado (leitura anterior igual à atual).
  if (fatura.consumoKwh === null || fatura.consumoKwh === undefined || fatura.consumoKwh < 0) {
    faltando.push('Consumo (kWh)');
  }

  return faltando;
};

const ROTULOS_DOS_CAMPOS_DO_PROTHEUS: Record<string, string> = {
  emitente: 'emitente',
  faturaNumber: 'número',
  valorFatura: 'valor',
  dataEmissao: 'emissão',
};

/** Campos gravados com o valor do documento de entrada do Protheus, em ordem de leitura. */
export const camposVindosDoProtheus = (fatura: Fatura) =>
  (fatura.camposDoProtheus ?? []).map((campo) => ROTULOS_DOS_CAMPOS_DO_PROTHEUS[campo] ?? campo);

// Valor lido no PDF pode diferir do Protheus por um dígito mal lido; acima disso
// é provável que o PDF seja de outra nota.
const LIMITE_DIFERENCA_VALOR = 0.05;
// Mês de referência normal: o da emissão ou até 2 meses antes (ou 1 depois).
const MESES_ANTES_DA_EMISSAO = 2;
const MESES_DEPOIS_DA_EMISSAO = 1;

// "MM/AAAA" -> nº de meses desde o ano 0, para comparar.
const mesesDaReferencia = (referencia: string | null) => {
  const partes = referencia?.match(/^(\d{2})\/(\d{4})$/);
  return partes ? Number(partes[2]) * 12 + Number(partes[1]) : null;
};

const mesesDaEmissao = (data: string | null) => {
  const iso = emissaoIso(data);
  return iso ? Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) : null;
};

/**
 * O que indica problema de verdade numa fatura do Protheus: PDF de outra nota ou
 * erro no documento de entrada. Diferença pequena entre a IA e o Protheus não
 * conta (o Protheus vale). Some depois que alguém confere e salva pelo Editar.
 */
export const divergenciasComProtheus = (fatura: Fatura) => {
  const divergencias: string[] = [];
  const lido = fatura.leituraDaIa;
  if (fatura.origem !== 'PROTHEUS' || fatura.status !== 'CONCLUIDO' || !lido) return divergencias;

  const valorProtheus = fatura.valorBrutoProtheus;
  if (
    lido.valorFatura > 0 &&
    valorProtheus &&
    valorProtheus > 0 &&
    Math.abs(lido.valorFatura - valorProtheus) / valorProtheus > LIMITE_DIFERENCA_VALOR
  ) {
    divergencias.push(
      `O valor lido no PDF (${formatarMoeda(lido.valorFatura)}) difere mais de 5% do valor no Protheus (${formatarMoeda(valorProtheus)}). Confira se o PDF anexado é desta nota.`,
    );
  }

  const referencia = mesesDaReferencia(fatura.mesReferencia);
  const emissao = mesesDaEmissao(fatura.dataEmissao);
  if (referencia !== null && emissao !== null) {
    const distancia = emissao - referencia;
    if (distancia > MESES_ANTES_DA_EMISSAO || distancia < -MESES_DEPOIS_DA_EMISSAO) {
      const emissaoFormatada = formatarEmissaoIso(emissaoIso(fatura.dataEmissao)!);
      divergencias.push(
        `O mês de referência (${fatura.mesReferencia}) não combina com a emissão (${emissaoFormatada}). Confira o mês de referência lido do PDF ou a data no Protheus.`,
      );
    }
  }

  return divergencias;
};
