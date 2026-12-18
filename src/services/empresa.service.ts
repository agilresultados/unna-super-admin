import { apiService } from './api';

export interface Endereco {
  id?: string;
  cep: string;
  logradouro: string;
  numero?: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  estado: string;
  pais?: string;
}

export interface MaquinaCartao {
  id: string;
  nome: string;
  debito: number;
  credito: number;
}

/**
 * Lista as maquininhas configuradas em `empresa.configuracoes.maquinas`.
 * Fallback retrocompatível: se só houver o formato antigo `taxas_maquina`,
 * trata-o como uma única máquina.
 */
export const getMaquinas = (config: any): MaquinaCartao[] => {
  const maquinas = config?.maquinas;
  if (Array.isArray(maquinas) && maquinas.length > 0) {
    return maquinas.map((m: any) => ({
      id: String(m?.id ?? ''),
      nome: String(m?.nome ?? 'Maquininha'),
      debito: Number(m?.debito) || 0,
      credito: Number(m?.credito) || 0,
    }));
  }
  const legado = config?.taxas_maquina;
  if (legado) {
    return [{ id: 'legacy', nome: 'Maquininha', debito: Number(legado?.debito) || 0, credito: Number(legado?.credito) || 0 }];
  }
  return [];
};

/** Resolve o percentual de taxa da máquina escolhida (ou padrão) para um método de cartão. */
export const resolverTaxaMaquina = (config: any, metodo: string, maquinaId?: string): number => {
  const maquinas = getMaquinas(config);
  if (maquinas.length === 0) return 0;
  const maquina = (maquinaId && maquinas.find(m => m.id === maquinaId)) || maquinas[0];
  const mp = (metodo || '').toLowerCase();
  const isDebito = mp.includes('debito') || mp.includes('débito');
  return isDebito ? maquina.debito : maquina.credito;
};

export interface Empresa {
  id: string;
  nome_negocio: string;
  telefone?: string;
  email?: string;
  endereco?: Endereco;
  cnpj?: string;
  configuracoes: any;
  status: string;
  createdAt: string;
  updatedAt: string;
  registered_at?: string;
  slug?: string;
  avatar_url?: string;
}

export interface CreateEmpresaData {
  nome_negocio: string;
  email?: string;
  telefone?: string;
  /** No modal de superadmin o endereço é string livre; na API pode ser objeto. */
  endereco?: Endereco | string;
  cnpj?: string;
  configuracoes?: any;
  slug?: string;
}

export interface UpdateEmpresaData {
  nome_negocio?: string;
  email?: string;
  telefone?: string;
  endereco?: Endereco | string;
  cnpj?: string;
  configuracoes?: any;
  status?: string;
  slug?: string;
}

export interface RegisterEmpresaData {
  empresa: {
    nome_negocio: string;
    telefone?: string;
    endereco?: string;
    cnpj?: string;
  };
  admin: {
    nome_admin: string;
    email_admin?: string;
    telefone_admin?: string;
    senha?: string;
    auth_provider?: string;
    googleId?: string;
    appleId?: string;
    termos_aceitos?: boolean;
  };
  /** Atribuição de marketing (first-touch): gclid/utm_* capturados do anúncio. */
  marketing?: {
    gclid?: string;
    gbraid?: string;
    wbraid?: string;
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
    utm_term?: string;
    landing_url?: string;
    referrer?: string;
  };
}

/** Linha de breakdown do relatório de atribuição (por fonte ou por campanha). */
export interface AtribuicaoGrupo {
  valor: string;
  total: number;
  adDriven: number;
  google: number;
  meta: number;
  ativas: number;
}

export interface CadastroAtribuido {
  id: string;
  nome_negocio: string;
  createdAt: string;
  gclid?: string | null;
  gbraid?: string | null;
  wbraid?: string | null;
  fbclid?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  assinatura_status?: 'ACTIVE' | 'TRIAL' | 'PENDING' | 'CANCELLED' | 'EXPIRED' | null;
  assinatura_plano?: string | null;
  assinatura_data_fim?: string | null;
  /** Contato no critério do painel SDR: da empresa, senão do admin mais antigo. */
  email?: string | null;
  telefone?: string | null;
  /** Status da empresa (`suspended` quando a conta foi suspensa). */
  status?: string;
  admin?: { nome: string; email: string | null; telefone: string | null } | null;
  /** Marca gravada para o histórico: plataformas ("google,meta") ou "nenhum". */
  atribuicao_periodo?: string | null;
  /** Origem pela ordem de prioridade do backend (marketing/atribuicao-periodo.ts). */
  atribuicao?: AtribuicaoCadastro;
  /** Dia do cadastro no fuso de Brasília (YYYY-MM-DD). */
  dia_cadastro?: string;
  /** Tem ao menos um pagamento confirmado. */
  pagou?: boolean;
  /** Soma dos pagamentos confirmados (bruto). */
  receita?: number;
  /** Mensalidade hoje, se a assinatura estiver ativa (anual ÷ 12). */
  mrr?: number;
}

export type TipoAtribuicao = 'anuncio' | 'organico' | 'presumido' | 'misto' | 'sem';

export interface AtribuicaoCadastro {
  tipo: TipoAtribuicao;
  plataformas: string[];
  motivo:
    | 'click_id'
    | 'utm_campanha'
    | 'utm_pago'
    | 'bio_instagram'
    | 'indicacao_afiliado'
    | 'marca_gravada'
    | 'periodo'
    | 'nenhum';
}

export type TipoPeriodoDivulgacao = 'ANUNCIO' | 'ORGANICO';

/** Período em que uma campanha ou ação orgânica esteve no ar. */
export interface PeriodoDivulgacao {
  id: string;
  tipo: TipoPeriodoDivulgacao;
  plataforma: string;
  descricao?: string | null;
  /** YYYY-MM-DD (o backend devolve ISO à meia-noite UTC). */
  inicio: string;
  fim: string;
  investimento: number;
  utm_campaign?: string | null;
}

export interface PeriodoDivulgacaoInput {
  tipo: TipoPeriodoDivulgacao;
  plataforma: string;
  descricao?: string;
  inicio: string;
  fim: string;
  investimento?: number;
  utm_campaign?: string;
}

export interface ResumoPeriodoDivulgacao {
  dias: { inicio: string; fim: string; com_anuncio: number; sem_anuncio: number };
  investimento: number;
  pagantes: number;
  pagantes_anuncio_confirmado: number;
  pagantes_presumidos: number;
  pagantes_mistos: number;
  pagantes_organicos: number;
  pagantes_sem_atribuicao: number;
  pagantes_atribuidos: number;
  mrr_atribuido: number;
  receita_atribuida: number;
  custo_por_pagante: number | null;
  /** Pagantes com marca "nenhum" (importação de 12/05), fora da comparação por dia. */
  pagantes_fora_da_comparacao?: number;
  pagantes_em_dias_com_anuncio: number;
  pagantes_em_dias_sem_anuncio: number;
  pagantes_por_dia_com_anuncio: number | null;
  pagantes_por_dia_sem_anuncio: number | null;
}

export interface RelatorioAtribuicao {
  periodo: { inicio: string | null; fim: string | null };
  resumo: {
    total_cadastros: number;
    atribuiveis_a_anuncio: number;
    atribuiveis_google: number;
    atribuiveis_meta: number;
    com_utm: number;
    sem_atribuicao: number;
    assinaturas_ativas: number;
    ativas_de_anuncio: number;
    ativas_google: number;
    ativas_meta: number;
  };
  /** Ausente em backend anterior aos períodos de divulgação. */
  periodo_divulgacao?: ResumoPeriodoDivulgacao;
  periodos?: PeriodoDivulgacao[];
  por_fonte: AtribuicaoGrupo[];
  por_campanha: AtribuicaoGrupo[];
  cadastros: CadastroAtribuido[];
}

class EmpresaService {
  async getEmpresas(params?: { 
    page?: number; 
    limit?: number; 
    search?: string;
    status?: string;
    subscriptionStatus?: string;
  }): Promise<{ data: Empresa[]; total: number; pages: number }> {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());
    if (params?.search) queryParams.append('search', params.search);
    if (params?.status && params.status !== 'all') queryParams.append('status', params.status);
    if (params?.subscriptionStatus && params.subscriptionStatus !== 'all') queryParams.append('subscriptionStatus', params.subscriptionStatus);

    return await apiService.get<{ data: Empresa[]; total: number; pages: number }>(`/empresas?${queryParams.toString()}`);
  }

  // Todas as empresas, página a página. Seletores que usavam `limit: 1000`
  // perdiam as mais antigas (a lista vem por createdAt desc) quando a base
  // passou de mil empresas.
  async getTodasEmpresas(): Promise<Empresa[]> {
    const limit = 500;
    const todas: Empresa[] = [];
    for (let page = 1; ; page++) {
      const { data, pages } = await this.getEmpresas({ page, limit });
      todas.push(...(data || []));
      if (!data?.length || page >= (pages || 1)) return todas;
    }
  }

  async getEmpresa(id: string, signal?: AbortSignal): Promise<Empresa> {
    return await apiService.get<Empresa>(`/empresas/${id}`, { signal });
  }

  async createEmpresa(data: CreateEmpresaData): Promise<Empresa> {
    return await apiService.post<Empresa>('/empresas', data);
  }

  async updateEmpresa(id: string, data: UpdateEmpresaData): Promise<Empresa> {
    return await apiService.put<Empresa>(`/empresas/${id}`, data);
  }

  async deleteEmpresa(id: string): Promise<void> {
    await apiService.delete(`/empresas/${id}`);
  }

  async registerEmpresa(data: RegisterEmpresaData): Promise<any> {
    return await apiService.post<any>('/empresas/register', data);
  }

  async gerarSlug(id: string): Promise<{ slug: string }> {
    return await apiService.post<{ slug: string }>(`/empresas/${id}/gerar-slug`, {});
  }

  async atualizarSlug(id: string, slug: string): Promise<{ slug: string; aviso?: string }> {
    return await apiService.put<{ slug: string; aviso?: string }>(`/empresas/${id}/slug`, { slug });
  }

  async verificarSlug(slug: string, empresaId?: string): Promise<{ disponivel: boolean; mensagem?: string }> {
    const params = empresaId ? `?empresaId=${empresaId}` : '';
    return await apiService.get<{ disponivel: boolean; mensagem?: string }>(`/empresas/verificar-slug/${slug}${params}`);
  }

  async uploadFotoEstabelecimento(id: string, file: File, index: number): Promise<{ url: string }> {
    return await apiService.uploadFile<{ url: string }>(`/empresas/${id}/upload-foto?index=${index}`, file);
  }

  async deleteFotoEstabelecimento(id: string, index: number): Promise<{ success: boolean }> {
    return await apiService.delete(`/empresas/${id}/foto/${index}`) as any;
  }

  async purgeEmpresa(id: string): Promise<void> {
    await apiService.delete(`/super-admin/empresas/${id}/purge`);
  }

  /**
   * Relatório de atribuição de marketing (superadmin).
   * Fonte de verdade para comparar com Google Ads e Meta: quantos cadastros do
   * período têm click-id de anúncio. Datas no formato YYYY-MM-DD.
   */
  async getRelatorioAtribuicao(params?: {
    inicio?: string;
    fim?: string;
  }): Promise<RelatorioAtribuicao> {
    const queryParams = new URLSearchParams();
    if (params?.inicio) queryParams.append('inicio', params.inicio);
    if (params?.fim) queryParams.append('fim', params.fim);
    const qs = queryParams.toString();
    return await apiService.get<RelatorioAtribuicao>(
      `/empresas/relatorio-atribuicao${qs ? `?${qs}` : ''}`,
    );
  }

  /** Períodos de anúncio e de ação orgânica usados na atribuição (superadmin). */
  async listarPeriodosDivulgacao(): Promise<PeriodoDivulgacao[]> {
    return await apiService.get<PeriodoDivulgacao[]>('/periodos-divulgacao');
  }

  async criarPeriodoDivulgacao(dados: PeriodoDivulgacaoInput): Promise<PeriodoDivulgacao> {
    return await apiService.post<PeriodoDivulgacao>('/periodos-divulgacao', dados);
  }

  async atualizarPeriodoDivulgacao(
    id: string,
    dados: Partial<PeriodoDivulgacaoInput>,
  ): Promise<PeriodoDivulgacao> {
    return await apiService.patch<PeriodoDivulgacao>(`/periodos-divulgacao/${id}`, dados);
  }

  async removerPeriodoDivulgacao(id: string): Promise<void> {
    await apiService.delete(`/periodos-divulgacao/${id}`);
  }
}

export const empresaService = new EmpresaService(); 