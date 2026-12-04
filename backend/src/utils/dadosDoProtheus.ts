// Nas faturas do Protheus, o documento de entrada é a fonte oficial de emitente,
// número, valor e emissão: a IA erra o ano ou troca um dígito com frequência, o
// Protheus quase nunca. Esses campos são gravados com o valor do Protheus e o que
// a IA leu fica em "leituraDaIa", só para conferência (diferença grande indica PDF
// anexado na nota errada ou erro no Protheus). O que o Protheus não tem (consumo,
// UC, demanda...) continua vindo só da IA.
export const CAMPOS_DO_PROTHEUS = ['emitente', 'faturaNumber', 'valorFatura', 'dataEmissao'] as const;
export type CampoDoProtheus = (typeof CAMPOS_DO_PROTHEUS)[number];

interface DadosLidos {
  emitente: string | null;
  faturaNumber: string | null;
  valorFatura: number;
  dataEmissao: string | null;
}

export type LeituraDaIa = Pick<DadosLidos, CampoDoProtheus>;

interface FaturaDoProtheus {
  origem?: string | null;
  chaveProtheus?: string | null;
  fornecedorProtheus?: string | null;
  valorBrutoProtheus?: number | null;
  emissaoProtheus?: string | null; // AAAA-MM-DD
}

const vazio = (valor: string | null | undefined) => !valor || !valor.trim();

// "AAAA-MM-DD" -> "DD/MM/AAAA", o mesmo formato que a IA devolve.
const emissaoBr = (iso: string) => iso.split('-').reverse().join('/');

/** Valores do documento de entrada para os campos que o Protheus tem (os vazios ficam de fora). */
function valoresDoProtheus(fatura: FaturaDoProtheus): Partial<DadosLidos> {
  const valores: Partial<DadosLidos> = {};
  const documento = fatura.chaveProtheus?.split('|')[2];

  if (!vazio(fatura.fornecedorProtheus)) valores.emitente = fatura.fornecedorProtheus!.trim();
  if (!vazio(documento)) valores.faturaNumber = documento!.trim();
  if (fatura.valorBrutoProtheus && fatura.valorBrutoProtheus > 0) valores.valorFatura = fatura.valorBrutoProtheus;
  if (fatura.emissaoProtheus && /^\d{4}-\d{2}-\d{2}$/.test(fatura.emissaoProtheus)) {
    valores.dataEmissao = emissaoBr(fatura.emissaoProtheus);
  }
  return valores;
}

export function aplicarDadosDoProtheus<T extends DadosLidos>(lidos: T, fatura: FaturaDoProtheus) {
  if (fatura.origem !== 'PROTHEUS') {
    return { dados: lidos, camposDoProtheus: [] as CampoDoProtheus[], leituraDaIa: null };
  }

  const doProtheus = valoresDoProtheus(fatura);
  const leituraDaIa: LeituraDaIa = {
    emitente: lidos.emitente,
    faturaNumber: lidos.faturaNumber,
    valorFatura: lidos.valorFatura,
    dataEmissao: lidos.dataEmissao,
  };

  return {
    dados: { ...lidos, ...doProtheus },
    camposDoProtheus: CAMPOS_DO_PROTHEUS.filter((campo) => campo in doProtheus),
    leituraDaIa,
  };
}
