import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertCircle, CheckSquare, Loader2, Plus, RefreshCw, Search, Send, Square, Users } from 'lucide-react'
import { toast } from 'sonner'
import { supportService, type DestinatarioAviso, type ModeloOficial } from '@/services/support.service'
import { nomeDeTratamento } from '@/utils/nomeTratamento'

const CAMPO =
    'w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-800 dark:text-white focus:ring-1 focus:ring-green-500 focus:outline-none disabled:opacity-50'
const CARTAO = 'bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm'
const TITULO = 'font-bold text-gray-800 dark:text-white flex items-center gap-1.5'

const SITUACAO: Record<string, string> = {
    APPROVED: 'Aprovado',
    PENDING: 'Em análise na Meta',
    IN_APPEAL: 'Em recurso',
    REJECTED: 'Recusado',
    PAUSED: 'Pausado pela Meta',
    DISABLED: 'Desativado pela Meta',
}

const EM_BRANCO = { nome: '', categoria: 'UTILITY', corpo: '', rodape: 'Equipe Unna', exemplos: [] as string[] }

/** Pontos de partida: o aviso de início e o de fim, que a dona recebe por este mesmo número. */
const SUGESTOES = [
    {
        rotulo: 'Início da manutenção',
        modelo: {
            ...EM_BRANCO,
            nome: 'aviso_manutencao_whatsapp',
            corpo:
                'Olá, {{1}}! Aqui é a equipe da Unna.\n\n' +
                'Vamos fazer uma manutenção na conexão de WhatsApp do sistema: {{2}}.\n\n' +
                '*Durante a manutenção:*\n' +
                '• Confirmações e lembretes automáticos podem não ser enviados. Se tiver clientes nas próximas horas, confirme direto pelo seu WhatsApp.\n' +
                '• Sua agenda, seus clientes e seu financeiro continuam funcionando normalmente.\n\n' +
                '*Depois da manutenção:*\n' +
                'Pode ser preciso conectar seu WhatsApp de novo no painel. Vamos avisar por aqui quando terminar; espere esse aviso antes de reconectar.',
            exemplos: ['Ana', 'hoje, 31/12, a partir das 20h'],
        },
    },
    {
        rotulo: 'Fim da manutenção',
        modelo: {
            ...EM_BRANCO,
            nome: 'aviso_manutencao_concluida',
            corpo:
                'Olá, {{1}}! A manutenção na conexão de WhatsApp do sistema Unna terminou.\n\n' +
                'Confira no painel, na tela *WhatsApp*, se o seu número aparece conectado. Se estiver desconectado, toque em *Conectar* e leia o QR Code com o celular do salão.\n\n' +
                'As confirmações e os lembretes automáticos só voltam a sair com o WhatsApp conectado.',
            exemplos: ['Ana'],
        },
    },
]

const variaveisDe = (texto: string) =>
    [...new Set([...texto.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => m[1]))].sort((a, b) => Number(a) - Number(b))

const chave = (m: ModeloOficial) => `${m.nome}|${m.idioma}`
const mensagemDe = (error: unknown) => (error instanceof Error ? error.message : 'Algo deu errado')

export default function AvisoOficial({
    progresso,
    onEnfileirado,
}: {
    progresso: ReactNode
    onEnfileirado: (notificacaoId: string) => void
}) {
    const [tolerancia, setTolerancia] = useState(3)
    const [destinatarios, setDestinatarios] = useState<DestinatarioAviso[]>([])
    const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
    const [busca, setBusca] = useState('')
    const [carregandoPublico, setCarregandoPublico] = useState(true)

    const [modelos, setModelos] = useState<ModeloOficial[]>([])
    const [carregandoModelos, setCarregandoModelos] = useState(true)
    const [erroModelos, setErroModelos] = useState<string | null>(null)
    const [modeloId, setModeloId] = useState('')
    const [valores, setValores] = useState<Record<string, string>>({})

    const [novo, setNovo] = useState<typeof EM_BRANCO | null>(null)
    const [criando, setCriando] = useState(false)
    const [telefoneTeste, setTelefoneTeste] = useState('')
    const [testando, setTestando] = useState(false)
    const [confirmando, setConfirmando] = useState(false)
    const [enviando, setEnviando] = useState(false)

    useEffect(() => {
        let atual = true
        setCarregandoPublico(true)
        setConfirmando(false)
        supportService
            .getDestinatariosAviso(tolerancia)
            .then((lista) => {
                if (!atual) return
                setDestinatarios(lista)
                setSelecionados(new Set(lista.filter((d) => d.telefone).map((d) => d.empresaId)))
            })
            .catch((error) => {
                if (!atual) return
                setDestinatarios([])
                setSelecionados(new Set())
                toast.error(`Não deu para carregar os salões: ${mensagemDe(error)}`)
            })
            .finally(() => atual && setCarregandoPublico(false))
        return () => {
            atual = false
        }
    }, [tolerancia])

    const carregarModelos = useCallback(async () => {
        setCarregandoModelos(true)
        try {
            // Os de autenticação são códigos de login: nunca servem para aviso.
            const lista = (await supportService.getModelosOficiais()).filter((m) => m.categoria !== 'AUTHENTICATION')
            setModelos(lista.sort((a, b) => a.nome.localeCompare(b.nome)))
            setErroModelos(null)
        } catch (error) {
            setErroModelos(mensagemDe(error))
        } finally {
            setCarregandoModelos(false)
        }
    }, [])

    useEffect(() => {
        carregarModelos()
    }, [carregarModelos])

    const modelo = modelos.find((m) => chave(m) === modeloId)
    const comTelefone = destinatarios.filter((d) => d.telefone)
    const semTelefone = destinatarios.length - comTelefone.length
    const escolhidos = comTelefone.filter((d) => selecionados.has(d.empresaId))
    const visiveis = useMemo(() => {
        const termo = busca.trim().toLowerCase()
        if (!termo) return destinatarios
        return destinatarios.filter((d) =>
            [d.nome, d.nomeEmpresa, d.telefone].some((campo) => campo?.toLowerCase().includes(termo)),
        )
    }, [destinatarios, busca])

    const faltaValor = !!modelo && modelo.variaveis.some((v) => !valores[v]?.trim())
    const podeEnviar = !!modelo && !modelo.bloqueio && !faltaValor

    const previa = useMemo(() => {
        if (!modelo) return ''
        const exemplo = escolhidos[0]
        const empresa = exemplo?.nomeEmpresa || 'Studio Exemplo'
        const nome = nomeDeTratamento(exemplo?.nome || '') || empresa
        return modelo.corpo.replace(/\{\{\s*(\d+)\s*\}\}/g, (original, v) =>
            valores[v]?.trim()
                ? valores[v].replace(/\{nome_admin\}/g, () => nome).replace(/\{nome_empresa\}/g, () => empresa)
                : original,
        )
    }, [modelo, valores, escolhidos])

    const escolherModelo = (id: string) => {
        const escolhido = modelos.find((m) => chave(m) === id)
        setModeloId(id)
        setConfirmando(false)
        // Nos nossos modelos a {{1}} é sempre o nome; o resto depende do aviso.
        setValores(escolhido?.variaveis.includes('1') ? { '1': '{nome_admin}' } : {})
    }

    const alternar = (empresaId: string) => {
        setConfirmando(false)
        setSelecionados((atual) => {
            const proximo = new Set(atual)
            if (!proximo.delete(empresaId)) proximo.add(empresaId)
            return proximo
        })
    }

    const criarModelo = async () => {
        if (!novo) return
        setCriando(true)
        try {
            const r = await supportService.criarModeloOficial(novo)
            toast.success(`Modelo enviado para a Meta: ${SITUACAO[r.status] || r.status}`)
            if (r.categoria && r.categoria !== novo.categoria) {
                toast.warning('A Meta mudou a categoria para marketing, que custa mais por mensagem.')
            }
            setNovo(null)
            await carregarModelos()
        } catch (error) {
            toast.error(mensagemDe(error))
        } finally {
            setCriando(false)
        }
    }

    const enviarTeste = async () => {
        if (!modelo) return
        setTestando(true)
        try {
            const r = await supportService.testarAvisoOficial({
                templateName: modelo.nome,
                templateLang: modelo.idioma,
                valores,
                telefone: telefoneTeste,
            })
            toast.success(`Teste enviado para ${r.telefone}`)
        } catch (error) {
            toast.error(mensagemDe(error))
        } finally {
            setTestando(false)
        }
    }

    const enviar = async () => {
        if (!modelo) return
        setEnviando(true)
        try {
            const r = await supportService.enviarAvisoOficial({
                templateName: modelo.nome,
                templateLang: modelo.idioma,
                valores,
                recipients: escolhidos.map((d) => ({
                    id: d.id || undefined,
                    phone: d.telefone!,
                    nome: d.nome || undefined,
                    nomeEmpresa: d.nomeEmpresa,
                })),
            })
            toast.success(`Aviso na fila para ${r.total} salões`)
            if (r.invalidos.length) toast.warning(`Telefone inválido: ${r.invalidos.join(', ')}`)
            // Desmarca para um segundo clique não repetir o envio.
            setSelecionados(new Set())
            onEnfileirado(r.notificacaoId)
        } catch (error) {
            toast.error(mensagemDe(error))
        } finally {
            setConfirmando(false)
            setEnviando(false)
        }
    }

    return (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 p-6 items-start">
            <section className={`xl:col-span-5 ${CARTAO} overflow-hidden flex flex-col h-[650px]`}>
                <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 space-y-2">
                    <div className="flex items-center justify-between">
                        <h2 className={TITULO}>
                            <Users className="w-4 h-4 text-green-600" /> Salões ({destinatarios.length})
                        </h2>
                        <button
                            onClick={() => {
                                setConfirmando(false)
                                setSelecionados(
                                    escolhidos.length === comTelefone.length
                                        ? new Set()
                                        : new Set(comTelefone.map((d) => d.empresaId)),
                                )
                            }}
                            className="text-xs text-green-600 hover:text-green-700 dark:text-green-400 font-bold"
                        >
                            {escolhidos.length === comTelefone.length && comTelefone.length > 0
                                ? 'Desmarcar todos'
                                : 'Marcar todos'}
                        </button>
                    </div>
                    <select
                        aria-label="Público"
                        value={tolerancia}
                        onChange={(e) => setTolerancia(Number(e.target.value))}
                        className={CAMPO}
                    >
                        <option value={0}>Assinatura em dia</option>
                        <option value={3}>Em dia ou atrasada até 3 dias</option>
                        <option value={7}>Em dia ou atrasada até 7 dias</option>
                        <option value={30}>Em dia ou atrasada até 30 dias</option>
                    </select>
                    <div className="relative">
                        <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                        <input
                            value={busca}
                            onChange={(e) => setBusca(e.target.value)}
                            placeholder="Buscar por nome, telefone ou salão"
                            className={`${CAMPO} pl-9`}
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
                    {carregandoPublico ? (
                        <div className="flex items-center justify-center h-full">
                            <Loader2 className="w-6 h-6 animate-spin text-green-600" />
                        </div>
                    ) : visiveis.length === 0 ? (
                        <p className="p-8 text-center text-gray-500 text-sm">Nenhum salão encontrado.</p>
                    ) : (
                        visiveis.map((d) => (
                            <button
                                key={d.empresaId}
                                disabled={!d.telefone}
                                onClick={() => alternar(d.empresaId)}
                                aria-pressed={selecionados.has(d.empresaId)}
                                className="w-full text-left p-3 flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-800/40 disabled:cursor-not-allowed"
                            >
                                {selecionados.has(d.empresaId) ? (
                                    <CheckSquare className="w-5 h-5 text-green-600 shrink-0" />
                                ) : (
                                    <Square className="w-5 h-5 text-gray-400 shrink-0" />
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className="block font-semibold text-sm text-gray-900 dark:text-white truncate">
                                        {d.nomeEmpresa}
                                    </span>
                                    <span className="block text-xs text-gray-500 truncate">
                                        {d.nome || 'Sem nome'} · {d.telefone || 'sem telefone'}
                                    </span>
                                </span>
                                {d.assinaturaFim && new Date(d.assinaturaFim) < new Date() && (
                                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                                        venceu em {new Date(d.assinaturaFim).toLocaleDateString('pt-BR')}
                                    </span>
                                )}
                            </button>
                        ))
                    )}
                </div>

                <div className="p-4 bg-gray-50 dark:bg-gray-900/50 border-t border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-600 dark:text-gray-300">
                    {escolhidos.length} de {comTelefone.length} marcados
                    {semTelefone > 0 && (
                        <span className="text-amber-600 dark:text-amber-400"> · {semTelefone} sem telefone não recebem</span>
                    )}
                </div>
            </section>

            <div className="xl:col-span-7 flex flex-col gap-6">
                <section className={`${CARTAO} p-6 space-y-4`}>
                    <div className="flex items-center justify-between gap-3">
                        <h2 className={TITULO}>
                            <Send className="w-4 h-4 text-green-600" /> Mensagem
                        </h2>
                        <div className="flex items-center gap-4 text-xs font-bold text-green-600 dark:text-green-400">
                            <button onClick={carregarModelos} disabled={carregandoModelos} className="flex items-center gap-1 disabled:opacity-50">
                                <RefreshCw className={`w-3.5 h-3.5 ${carregandoModelos ? 'animate-spin' : ''}`} /> Atualizar
                            </button>
                            <button onClick={() => setNovo(novo ? null : EM_BRANCO)} className="flex items-center gap-1">
                                <Plus className="w-3.5 h-3.5" /> {novo ? 'Fechar' : 'Novo modelo'}
                            </button>
                        </div>
                    </div>

                    {erroModelos && (
                        <p className="text-sm text-red-600 dark:text-red-400">Não deu para ler os modelos: {erroModelos}</p>
                    )}

                    <select
                        aria-label="Modelo"
                        value={modeloId}
                        onChange={(e) => escolherModelo(e.target.value)}
                        disabled={carregandoModelos && modelos.length === 0}
                        className={CAMPO}
                    >
                        <option value="">{carregandoModelos ? 'Carregando modelos...' : 'Escolha um modelo'}</option>
                        {modelos.map((m) => (
                            <option key={chave(m)} value={chave(m)}>
                                {m.nome}
                                {m.idioma !== 'pt_BR' && ` [${m.idioma}]`} ({SITUACAO[m.status] || m.status})
                            </option>
                        ))}
                    </select>

                    {modelo?.bloqueio && (
                        <p className="text-sm text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                            {modelo.bloqueio}
                            {modelo.motivoRejeicao && ` (motivo: ${modelo.motivoRejeicao})`}
                        </p>
                    )}

                    {modelo?.variaveis.map((v) => (
                        <label key={v} className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
                            {`Variável {{${v}}}`}
                            <input
                                value={valores[v] || ''}
                                onChange={(e) => {
                                    setConfirmando(false)
                                    setValores({ ...valores, [v]: e.target.value })
                                }}
                                placeholder="Texto, {nome_admin} ou {nome_empresa}"
                                className={`${CAMPO} mt-1 font-normal`}
                            />
                        </label>
                    ))}

                    {modelo && (
                        <div className="p-4 bg-gray-50 dark:bg-gray-950 rounded-lg border border-dashed border-gray-200 dark:border-gray-800 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">
                            {modelo.cabecalho && <strong className="block mb-1">{modelo.cabecalho}</strong>}
                            {previa}
                            {modelo.rodape && <span className="block mt-2 text-xs text-gray-500">{modelo.rodape}</span>}
                            {modelo.botoes.map((b) => (
                                <span key={b} className="block mt-2 text-green-600 font-semibold">
                                    {b}
                                </span>
                            ))}
                        </div>
                    )}

                    {modelo && (
                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                aria-label="Telefone para teste"
                                value={telefoneTeste}
                                onChange={(e) => setTelefoneTeste(e.target.value)}
                                placeholder="Seu WhatsApp, com DDD, para testar"
                                className={CAMPO}
                            />
                            <button
                                onClick={enviarTeste}
                                disabled={!podeEnviar || !telefoneTeste.trim() || testando}
                                className="px-4 py-2 border border-green-600 text-green-700 dark:text-green-400 rounded-lg text-sm font-bold whitespace-nowrap disabled:opacity-50"
                            >
                                {testando ? 'Enviando...' : 'Enviar teste'}
                            </button>
                        </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                        <p className="text-xs text-gray-500">A Meta cobra por mensagem entregue. Saem cerca de 20 por minuto, a partir das 8h.</p>
                        {confirmando ? (
                            <div className="flex gap-2">
                                <button onClick={() => setConfirmando(false)} disabled={enviando} className="px-4 py-2.5 text-sm font-bold text-gray-600 dark:text-gray-300">
                                    Voltar
                                </button>
                                <button
                                    onClick={enviar}
                                    disabled={enviando}
                                    className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-sm whitespace-nowrap disabled:opacity-50"
                                >
                                    {enviando ? 'Enviando...' : `Confirmar envio para ${escolhidos.length} salões`}
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={() => setConfirmando(true)}
                                disabled={!podeEnviar || escolhidos.length === 0}
                                className="px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-bold text-sm whitespace-nowrap disabled:opacity-50"
                            >
                                Enviar para {escolhidos.length} salões
                            </button>
                        )}
                    </div>
                </section>

                {novo && <NovoModelo novo={novo} onChange={setNovo} onEnviar={criarModelo} enviando={criando} />}
                {progresso}
            </div>
        </div>
    )
}

function NovoModelo({
    novo,
    onChange,
    onEnviar,
    enviando,
}: {
    novo: typeof EM_BRANCO
    onChange: (novo: typeof EM_BRANCO) => void
    onEnviar: () => void
    enviando: boolean
}) {
    const variaveis = variaveisDe(novo.corpo)
    return (
        <section className={`${CARTAO} p-6 space-y-3`}>
            <h2 className={TITULO}>Novo modelo</h2>
            <p className="text-xs text-gray-500">
                A Meta analisa o texto antes do primeiro envio. Costuma levar minutos, mas pode chegar a 24 horas ou mais.
            </p>
            <div className="flex flex-wrap gap-2">
                {SUGESTOES.map((s) => (
                    <button
                        key={s.rotulo}
                        onClick={() => onChange(s.modelo)}
                        className="px-3 py-1 text-xs font-semibold border border-gray-200 dark:border-gray-700 rounded-full text-gray-600 dark:text-gray-300 hover:border-green-600"
                    >
                        {s.rotulo}
                    </button>
                ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
                <input
                    aria-label="Nome do modelo"
                    value={novo.nome}
                    onChange={(e) => onChange({ ...novo, nome: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })}
                    placeholder="nome_do_modelo"
                    className={CAMPO}
                />
                <select
                    aria-label="Categoria"
                    value={novo.categoria}
                    onChange={(e) => onChange({ ...novo, categoria: e.target.value })}
                    className={CAMPO}
                >
                    <option value="UTILITY">Utilidade (aviso sobre o serviço)</option>
                    <option value="MARKETING">Marketing (oferta ou novidade)</option>
                </select>
            </div>
            <div>
                <textarea
                    aria-label="Texto do modelo"
                    value={novo.corpo}
                    onChange={(e) => onChange({ ...novo, corpo: e.target.value })}
                    rows={12}
                    maxLength={1024}
                    placeholder="Olá, {{1}}! ..."
                    className={`${CAMPO} resize-y`}
                />
                <p className="text-xs text-gray-500">
                    {novo.corpo.length}/1024 · use {'{{1}}'}, {'{{2}}'} no que muda a cada envio, nunca no começo nem no fim
                </p>
            </div>
            {variaveis.map((v, i) => (
                <input
                    key={v}
                    aria-label={`Exemplo da variável ${v}`}
                    value={novo.exemplos[i] || ''}
                    onChange={(e) => {
                        const exemplos = [...novo.exemplos]
                        exemplos[i] = e.target.value
                        onChange({ ...novo, exemplos })
                    }}
                    placeholder={`Exemplo para {{${v}}}, a Meta exige`}
                    className={CAMPO}
                />
            ))}
            <input
                aria-label="Rodapé"
                value={novo.rodape}
                maxLength={60}
                onChange={(e) => onChange({ ...novo, rodape: e.target.value })}
                placeholder="Rodapé (opcional)"
                className={CAMPO}
            />
            <button
                onClick={onEnviar}
                disabled={enviando || !novo.nome || !novo.corpo.trim()}
                className="px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-bold text-sm disabled:opacity-50"
            >
                {enviando ? 'Enviando...' : 'Enviar para aprovação da Meta'}
            </button>
        </section>
    )
}
