import React, { useState } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import { toast } from 'sonner';
import { Calendar, Check, Copy, ExternalLink, Loader2, Send } from 'lucide-react';
import { sdrService, SdrLead, SdrTrackingEntry } from '@/services/sdr.service';
import { SDR_SEGMENTS, SdrSegmentKey, detectSegment, fillTemplate } from '@/data/sdrTemplates';
import {
  LeadActionsProps,
  SDR_STATUS_COLORS,
  SDR_STATUS_LABELS,
  daysSince,
  formatDateTime,
} from './sdrUi';

export type SdrLeadActionHandlers = Omit<LeadActionsProps, 'lead' | 'variant'>;

const leadContactName = (lead: SdrLead | null) =>
  (lead?.admin?.nome || lead?.nome_negocio || '').split(' ')[0] || '';

const suggestedDeadline = () =>
  new Date(Date.now() + 7 * 86400000).toLocaleDateString('pt-BR');

const templateVars = (lead: SdrLead | null) => ({
  nome: leadContactName(lead),
  plano: lead?.assinatura?.plano || null,
  data: suggestedDeadline(),
});

const telefoneDoLead = (lead: SdrLead | null) =>
  (lead?.telefone || lead?.admin?.telefone || '').replace(/\D/g, '');

/**
 * Atalhos do painel SDR (WhatsApp, abordagem, contato, histórico, +7 dias,
 * suspender/reativar) com os modais que eles abrem. Usado pelo painel SDR e
 * pela lista de cadastros da Atribuição, para falar com o lead onde ele aparece.
 *
 * `onChanged` roda depois de qualquer ação que altere o lead.
 */
export function useSdrLeadActions(onChanged: () => void) {
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [approachModalOpen, setApproachModalOpen] = useState(false);
  const [approachSegment, setApproachSegment] = useState<SdrSegmentKey>('trial');
  // Chave `${segmento}:${indice}` da mensagem em envio / já enviada neste modal.
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sentKeys, setSentKeys] = useState<Set<string>>(new Set());
  const [selectedLead, setSelectedLead] = useState<SdrLead | null>(null);
  const [trackingHistory, setTrackingHistory] = useState<SdrTrackingEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [contactForm, setContactForm] = useState({
    tipo_contato: 'whatsapp',
    resultado: '',
    notas: '',
    proximo_contato: '',
    status: 'CONTATADO',
  });

  const openContactModal = (lead: SdrLead) => {
    setSelectedLead(lead);
    setContactForm({ tipo_contato: 'whatsapp', resultado: '', notas: '', proximo_contato: '', status: 'CONTATADO' });
    setContactModalOpen(true);
  };

  const openHistoryModal = async (lead: SdrLead) => {
    setSelectedLead(lead);
    setHistoryModalOpen(true);
    setLoadingHistory(true);
    try {
      const data = await sdrService.getTrackingHistory(lead.id);
      setTrackingHistory(data);
    } catch {
      toast.error('Erro ao carregar histórico');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSubmitContact = async () => {
    if (!selectedLead || !contactForm.resultado) {
      toast.error('Preencha o resultado do contato');
      return;
    }
    try {
      await sdrService.createTracking(selectedLead.id, contactForm);
      toast.success('Contato registrado!');
      setContactModalOpen(false);
      onChanged();
    } catch {
      toast.error('Erro ao registrar contato');
    }
  };

  const handleEstenderAcesso = async (lead: SdrLead) => {
    if (!confirm(`Liberar mais 7 dias de acesso para ${lead.nome_negocio}?`)) return;
    try {
      const res = await sdrService.estenderAcesso(lead.id);
      if (res?.ok === false) {
        const motivos: Record<string, string> = {
          assinatura_ativa: 'Essa empresa já tem assinatura ativa.',
          ja_estendido: 'Essa empresa já recebeu o período extra uma vez.',
          nao_encontrada: 'Empresa não encontrada.',
        };
        toast.error(motivos[res.motivo] || 'Não foi possível estender o acesso');
        return;
      }
      toast.success('Acesso estendido em 7 dias');
      onChanged();
    } catch {
      toast.error('Erro ao estender o acesso');
    }
  };

  const handleSuspender = async (lead: SdrLead) => {
    if (!confirm(`Suspender a conta de ${lead.nome_negocio}?\n\nO login será bloqueado, mas TODOS os dados são preservados e a conta pode ser reativada depois.`)) return;
    try {
      await sdrService.suspenderEmpresa(lead.id, 'Suspensa manualmente pelo painel SDR');
      toast.success('Conta suspensa — dados preservados');
      onChanged();
    } catch {
      toast.error('Erro ao suspender a conta');
    }
  };

  const handleReativar = async (lead: SdrLead) => {
    try {
      await sdrService.reativarEmpresa(lead.id);
      toast.success('Conta reativada');
      onChanged();
    } catch {
      toast.error('Erro ao reativar a conta');
    }
  };

  const openWhatsApp = (lead: SdrLead) => {
    const phone = telefoneDoLead(lead);
    if (phone) window.open(`https://wa.me/${phone}`, '_blank');
    else toast.error('Telefone não disponível');
  };

  const openApproachModal = (lead: SdrLead) => {
    setSelectedLead(lead);
    const seg = detectSegment({
      assinaturaStatus: lead.assinatura?.status,
      temAssinatura: !!lead.assinatura,
      diasDesdeFim: daysSince(lead.assinatura?.data_fim ?? null),
    });
    setApproachSegment(seg);
    setSentKeys(new Set());
    setApproachModalOpen(true);
  };

  const copyMessage = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success('Mensagem copiada!');
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  const sendWhatsAppMessage = (lead: SdrLead | null, texto: string) => {
    const phone = telefoneDoLead(lead);
    if (!phone) {
      toast.error('Telefone não disponível');
      return;
    }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(texto)}`, '_blank');
  };

  /** Envio rápido pela sessão WAHA do suporte — sem passar pelo WhatsApp Web. */
  const sendViaSupportSession = async (lead: SdrLead | null, texto: string, rotulo: string, key: string) => {
    if (!lead || sendingKey) return;
    setSendingKey(key);
    try {
      await sdrService.enviarAbordagem(lead.id, { texto, rotulo });
      setSentKeys((prev) => new Set(prev).add(key));
      toast.success(`Mensagem enviada para ${leadContactName(lead) || lead.nome_negocio}`);
      onChanged();
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Erro ao enviar a mensagem');
    } finally {
      setSendingKey(null);
    }
  };

  const actions: SdrLeadActionHandlers = {
    onWhatsApp: openWhatsApp,
    onApproach: openApproachModal,
    onContact: openContactModal,
    onHistory: (lead) => { void openHistoryModal(lead); },
    onEstender: (lead) => { void handleEstenderAcesso(lead); },
    onSuspender: (lead) => { void handleSuspender(lead); },
    onReativar: (lead) => { void handleReativar(lead); },
  };

  const modals = (
    <>
      <Modal isOpen={contactModalOpen} onClose={() => setContactModalOpen(false)} title={`Registrar Contato — ${selectedLead?.nome_negocio || ''}`} size="lg">
        <div className="space-y-4">
          <div>
            <label className="text-xs font-bold text-gray-600 mb-1 block">Tipo de Contato</label>
            <select value={contactForm.tipo_contato} onChange={(e) => setContactForm((f) => ({ ...f, tipo_contato: e.target.value }))} className="h-9 w-full px-3 rounded-lg border border-gray-300 text-sm bg-white">
              <option value="whatsapp">WhatsApp</option>
              <option value="telefone">Telefone</option>
              <option value="email">E-mail</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-gray-600 mb-1 block">Resultado *</label>
            <select value={contactForm.resultado} onChange={(e) => setContactForm((f) => ({ ...f, resultado: e.target.value }))} className="h-9 w-full px-3 rounded-lg border border-gray-300 text-sm bg-white">
              <option value="">Selecione...</option>
              <option value="sem_resposta">Sem Resposta</option>
              <option value="respondeu">Respondeu</option>
              <option value="agendou_callback">Agendou Callback</option>
              <option value="rejeitou">Rejeitou</option>
              <option value="converteu">Converteu</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-gray-600 mb-1 block">Status Pipeline</label>
            <select value={contactForm.status} onChange={(e) => setContactForm((f) => ({ ...f, status: e.target.value }))} className="h-9 w-full px-3 rounded-lg border border-gray-300 text-sm bg-white">
              <option value="CONTATADO">Contatado</option>
              <option value="EM_NEGOCIACAO">Em Negociação</option>
              <option value="RECUPERADO">Recuperado</option>
              <option value="PERDIDO">Perdido</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-gray-600 mb-1 block">Notas</label>
            <textarea value={contactForm.notas} onChange={(e) => setContactForm((f) => ({ ...f, notas: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm min-h-[80px] resize-none" placeholder="Observações sobre o contato..." />
          </div>
          <div>
            <label className="text-xs font-bold text-gray-600 mb-1 block">Próximo Contato</label>
            <Input type="datetime-local" value={contactForm.proximo_contato} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setContactForm((f) => ({ ...f, proximo_contato: e.target.value }))} className="h-9 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setContactModalOpen(false)}>Cancelar</Button>
            <Button onClick={() => { void handleSubmitContact(); }} className="bg-primary text-white">Registrar Contato</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={historyModalOpen} onClose={() => setHistoryModalOpen(false)} title={`Histórico — ${selectedLead?.nome_negocio || ''}`} size="2xl">
        {loadingHistory ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary"></div>
          </div>
        ) : trackingHistory.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500 text-sm">Nenhum registro de contato ainda.</p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {trackingHistory.map((entry) => (
              <div key={entry.id} className="border border-gray-100 dark:border-gray-700 rounded-xl p-4 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${SDR_STATUS_COLORS[entry.status] || 'bg-gray-100'}`}>
                      {SDR_STATUS_LABELS[entry.status] || entry.status}
                    </span>
                    {entry.tipo_contato && entry.tipo_contato !== 'status_change' && (
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-medium uppercase">
                        {entry.tipo_contato}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-gray-400">{formatDateTime(entry.createdAt)}</span>
                </div>
                {entry.resultado && (
                  <p className="text-xs text-gray-700 dark:text-gray-300 mb-1">
                    <strong>Resultado:</strong> {entry.resultado}
                  </p>
                )}
                {entry.notas && (
                  <p className="text-xs text-gray-500 italic">{entry.notas}</p>
                )}
                {entry.proximo_contato && (
                  <div className="flex items-center gap-1 mt-2 text-[10px] text-blue-600">
                    <Calendar className="w-3 h-3" />
                    Próximo contato: {formatDateTime(entry.proximo_contato)}
                  </div>
                )}
                <div className="text-[10px] text-gray-400 mt-1">por {entry.sdrNome}</div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal isOpen={approachModalOpen} onClose={() => setApproachModalOpen(false)} title={`Abordagem — ${selectedLead?.nome_negocio || ''}`} size="2xl">
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1">
              <label className="text-[10px] font-bold uppercase text-gray-400 mb-1 block">Modelo de Abordagem</label>
              <select
                value={approachSegment}
                onChange={(e) => setApproachSegment(e.target.value as SdrSegmentKey)}
                className="h-9 w-full px-3 rounded-lg border border-gray-300 dark:border-gray-600 text-sm bg-white dark:bg-gray-700 dark:text-white"
              >
                {Object.values(SDR_SEGMENTS).map((seg) => (
                  <option key={seg.key} value={seg.key}>{seg.titulo}</option>
                ))}
              </select>
            </div>
            <div className="text-xs text-gray-500 sm:text-right sm:pb-2">
              Contato: <strong className="text-gray-700 dark:text-gray-200">{leadContactName(selectedLead) || '—'}</strong>
              {selectedLead?.assinatura?.plano && <> · Plano {selectedLead.assinatura.plano}</>}
            </div>
          </div>
          <div className="rounded-lg bg-gray-50 dark:bg-gray-700/40 p-3 text-xs space-y-1">
            <p className="text-gray-600 dark:text-gray-300"><strong>Diagnóstico:</strong> {SDR_SEGMENTS[approachSegment].diagnostico}</p>
            <p className="text-gray-600 dark:text-gray-300"><strong>Oferta:</strong> {SDR_SEGMENTS[approachSegment].oferta}</p>
          </div>
          <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
            {SDR_SEGMENTS[approachSegment].mensagens.map((msg, i) => {
              const texto = fillTemplate(msg.texto, templateVars(selectedLead));
              const key = `${approachSegment}:${i}`;
              const enviando = sendingKey === key;
              const enviado = sentKeys.has(key);
              return (
                <div key={i} className="border border-gray-100 dark:border-gray-700 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold uppercase text-purple-600">{msg.label}</span>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-gray-500" onClick={() => { void copyMessage(texto); }} title="Copiar">
                        <Copy className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-gray-500" onClick={() => sendWhatsAppMessage(selectedLead, texto)} title="Abrir no WhatsApp Web">
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        className={`h-7 px-2.5 text-xs text-white ${enviado ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-green-600 hover:bg-green-700'}`}
                        onClick={() => { void sendViaSupportSession(selectedLead, texto, msg.label, key); }}
                        disabled={!!sendingKey}
                        title="Enviar agora pela sessão WhatsApp do suporte"
                      >
                        {enviando ? (
                          <><Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> Enviando</>
                        ) : enviado ? (
                          <><Check className="w-3.5 h-3.5 mr-1" /> Enviada</>
                        ) : (
                          <><Send className="w-3.5 h-3.5 mr-1" /> Enviar</>
                        )}
                      </Button>
                    </div>
                  </div>
                  {msg.quando && (
                    <p className="text-[10px] text-gray-400 italic mb-1.5">Quando: {msg.quando}</p>
                  )}
                  <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap">{texto}</p>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </>
  );

  return { actions, modals };
}
