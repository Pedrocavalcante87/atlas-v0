'use client';

import { useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import type { ClienteAgrupado, StatusTitulo } from '@/types';
import { registrarEnvio, atualizarStatusTitulo } from '@/actions';
import { linkWhatsApp } from '@/lib/fotografia';
import { DIAS_SILENCIO_SEM_RESPOSTA } from '@/lib/prioridade';
import { rotuloReentrada } from '@/lib/contato';
import {
  comMaiuscula,
  formatarMoeda,
  iniciais,
  formatarTelefone,
  formatarData,
  formatarDataCurta,
  dataLocalISO,
  plural,
  rotuloVencimento,
} from '@/lib/format';
import type { NivelDePrioridade } from '@/lib/nivel-de-prioridade';
import Badge, { TOM_DO_NIVEL, tomDoPrazo } from './ui/Badge';
import { BotaoIcone, LinkIcone } from './ui/BotaoIcone';
import { Botao, BotaoLink } from './ui/Botao';
import {
  IconeWhatsApp,
  IconeTelefone,
  IconePago,
  IconePromessa,
  IconeSemResposta,
  IconeDivisa,
  IconeRetorno,
  IconeRaio,
  IconeVerificar,
  IconeChama,
  IconeBandeira,
  IconeRelogio,
} from './ui/Icone';
import { useAvisos } from './Avisos';
import type { ContatoDoCliente } from './FilaCobranca';

interface Props {
  grupo: ClienteAgrupado;
  contato: ContatoDoCliente | null;
  /** YYYY-MM-DD do servidor. Vem pronto para servidor e navegador concordarem na hidratação. */
  hoje: string;
  /** O título mais atrasado dele no recorte à vista (lib/filtro-da-fila.ts). */
  dias: number;
  /** Nível de urgência dele na fila de hoje (lib/nivel-de-prioridade.ts). */
  nivel: NivelDePrioridade;
  /** O próximo a cobrar: o botão dele já nasce em destaque. */
  proximo: boolean;
  /** Mora na fila, que segura a ordem enquanto houver linha aberta. */
  aberta: boolean;
  onAbrir: (abrir: boolean) => void;
  /** Falso quando o filtro ou a busca da fila esconde este cliente. */
  visivel: boolean;
}

// Ícone e palavra junto da cor: a cor sozinha não chega a quem não a distingue.
const NIVEL: Record<NivelDePrioridade, { rotulo: string; Icone: typeof IconeRaio }> = {
  critica: { rotulo: 'Crítica', Icone: IconeRaio },
  alta: { rotulo: 'Alta', Icone: IconeChama },
  media: { rotulo: 'Média', Icone: IconeBandeira },
  baixa: { rotulo: 'Baixa', Icone: IconeRelogio },
};

/** Quanto o botão diz "Registrado" antes de virar "Reenviar". */
const CONFIRMACAO_MS = 1800;

const ROTULO_RESOLVIDO: Record<StatusTitulo, string> = {
  pago: 'pago',
  promessa: 'prometeu pagar',
  sem_resposta: 'sem resposta',
  aberto: 'em aberto',
};

/**
 * Uma linha da fila: um CLIENTE, não um título. Um cliente com 3 títulos em
 * aberto ocupa uma linha, com mensagem e envio de WhatsApp consolidados —
 * ninguém gosta de receber 3 cobranças separadas da mesma empresa no mesmo
 * dia. Os títulos individuais aparecem ao expandir, porque o cliente pode
 * pagar um e não outro, e o registro de resultado é por título.
 */
export default function ClienteLinha({ grupo, contato, hoje, dias, nivel, proximo, aberta, onAbrir, visivel }: Props) {
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [acabouDeRegistrar, setAcabouDeRegistrar] = useState(false);
  const [erro, setErro] = useState('');
  const [emCurso, setEmCurso] = useState<string | null>(null);
  const [resolvidos, setResolvidos] = useState<Record<string, StatusTitulo>>({});
  const [confirmandoPago, setConfirmandoPago] = useState<string | null>(null);
  const [pedindoPromessa, setPedindoPromessa] = useState<string | null>(null);
  // Uma data por título, e só o registro apaga: fechar o formulário ou abrir o
  // de outro título não pode jogar fora o que já foi digitado.
  const [datasPromessa, setDatasPromessa] = useState<Record<string, string>>({});
  const avisar = useAvisos();

  const { cliente, titulos, valorTotal, diasAtrasoMax, mensagemConsolidada } =
    grupo;

  const pendentes = titulos.filter((t) => !resolvidos[t.id]);
  const tituloUnico = pendentes.length === 1 ? pendentes[0] : null;
  const idExpansao = `titulos-${cliente.id}`;

  // Um cliente com uma promessa quebrada e outro título que só voltou do
  // silêncio: a promessa quebrada é o que quem cobra precisa saber primeiro.
  const reentrada =
    titulos.find((t) => t.motivoReentrada === 'promessa_vencida') ??
    titulos.find((t) => t.motivoReentrada === 'silencio_expirado');

  async function handleEnviar() {
    setEnviando(true);
    setErro('');

    // O clique já abriu o WhatsApp numa aba nova: o que falta é saber se o
    // histórico ficou, e de quais títulos.
    let naoGravados: string[];
    try {
      const link = linkWhatsApp(cliente.telefone, mensagemConsolidada);
      ({ naoGravados } = await registrarEnvio(pendentes.map((t) => t.id), mensagemConsolidada, link));
    } catch {
      // Vão todos num comando só, então não há metade gravada. Mas a resposta
      // pode ter se perdido depois de gravar: "não confirmado" é o que se sabe.
      setErro(
        `A mensagem foi aberta, mas o registro do envio não foi confirmado${
          pendentes.length > 1 ? ` para nenhum dos ${pendentes.length} títulos` : ''
        }. Confira o histórico do cliente antes de cobrar de novo.`,
      );
      return;
    } finally {
      setEnviando(false);
    }

    if (naoGravados.length > 0) {
      const quais = pendentes
        .filter((t) => naoGravados.includes(t.id))
        .map((t) => `${formatarMoeda(t.valor)} (venc. ${formatarData(t.data_vencimento)})`);
      setErro(
        `Envio registrado em ${pendentes.length - naoGravados.length} de ${pendentes.length} títulos. ` +
          `Sem registro, porque não existe mais no banco: ${quais.join(', ')}.`,
      );
      return;
    }
    setEnviado(true);
    setAcabouDeRegistrar(true);
    window.setTimeout(() => setAcabouDeRegistrar(false), CONFIRMACAO_MS);
  }

  async function marcar(tituloId: string, status: StatusTitulo, promessa?: string) {
    const titulo = titulos.find((t) => t.id === tituloId);
    if (!titulo) return;
    setEmCurso(tituloId);
    setErro('');
    try {
      await atualizarStatusTitulo(tituloId, status, titulo.mensagem, promessa);
      setResolvidos((r) => ({ ...r, [tituloId]: status }));
      // Só o que era DESTE título. O registro leva segundos, e nesse tempo a
      // pessoa pode ter aberto o formulário de outro.
      setConfirmandoPago((id) => (id === tituloId ? null : id));
      setPedindoPromessa((id) => (id === tituloId ? null : id));
      setDatasPromessa((d) => ({ ...d, [tituloId]: '' }));
      // A confirmação vai para fora da linha: a revalidação tira o título da
      // fila, e com o único título do cliente a linha inteira some. Nome
      // completo, não o primeiro: em "FERREIRA & ASSOCIADOS ME" o primeiro
      // nome não identifica ninguém.
      const valor = formatarMoeda(titulo.valor);
      // Promessa para hoje NÃO tira o título da fila: a data já chegou, e o
      // domínio o mantém à vista para conferir o pagamento.
      const promessaParaHoje = promessa !== undefined && promessa <= dataLocalISO(new Date());
      avisar(
        status === 'pago'
          ? `${cliente.nome}: pagamento de ${valor} registrado.`
          : status === 'promessa' && promessa
          ? promessaParaHoje
            ? `${cliente.nome}: promessa de ${valor} para hoje. Fica na fila para você conferir o pagamento.`
            : `${cliente.nome}: promessa de ${valor} para ${formatarDataCurta(promessa)}. Sai da fila até lá.`
          : `${cliente.nome}: sem resposta registrado. Volta à fila em ${plural(DIAS_SILENCIO_SEM_RESPOSTA, 'dia', 'dias')}.`,
      );
    } catch {
      // Sem isto a linha mostraria "pago" com o banco intacto.
      setErro('Não foi possível registrar. Tente de novo.');
    } finally {
      setEmCurso(null);
    }
  }

  /** Pago é o único estado sem volta — pede confirmação; os outros dois são pausas. */
  function pedirConfirmacaoDePago(tituloId: string) {
    setPedindoPromessa(null);
    setConfirmandoPago(tituloId);
  }

  function alternarPromessa(tituloId: string) {
    setConfirmandoPago(null);
    setPedindoPromessa((id) => (id === tituloId ? null : tituloId));
  }

  const rotuloPrazo = rotuloVencimento(dias, 'curto');
  const prazo = (
    <Badge tom={tomDoPrazo(dias)}>
      <IconePromessa className="w-3 h-3" />
      {rotuloPrazo}
    </Badge>
  );
  // A mensagem cobra tudo o que o cliente deve, então o atraso maior não some.
  const outroAtraso = dias !== diasAtrasoMax && (
    <span className="self-center text-legenda text-texto-suave">
      também <span className="numero">{rotuloVencimento(diasAtrasoMax)}</span>
    </span>
  );
  const { rotulo: rotuloNivel, Icone: IconeNivel } = NIVEL[nivel];
  const prioridade = (
    <Badge tom={TOM_DO_NIVEL[nivel]}>
      <IconeNivel className="w-3 h-3" />
      <span className="xl:hidden sr-only">Prioridade </span>
      {rotuloNivel}
    </Badge>
  );
  // Abaixo do nome; em tela larga o contato tem coluna própria.
  const situacaoDoContato = contato ? (
    <span className={contato.hoje ? 'text-marca-700 font-normal' : ''}>
      {contato.hoje ? `Contatado ${contato.rotulo}` : `Último contato ${contato.rotulo}`}
    </span>
  ) : (
    // "Nestes títulos": a fila não lê o histórico de títulos já pagos, então
    // não sabe se houve contato por outro.
    <span>Sem contato nestes títulos</span>
  );
  const quantos = pendentes.length > 1 && (
    <span className="block text-legenda text-texto-suave numero">{pendentes.length} títulos</span>
  );
  const confirmacaoNaLinha = !aberta && tituloUnico !== null && confirmandoPago === tituloUnico.id;

  // Só esconde. O componente continua montado para não perder um envio em
  // curso nem o erro dele (ver FilaCobranca).
  if (!visivel) return null;

  const jaContatado = enviado || contato?.hoje === true;

  const expandir = (forma: 'livre' | 'contornado') => (
    <BotaoIcone
      forma={forma}
      rotulo={aberta ? 'Recolher títulos' : 'Ver títulos e mensagem'}
      aria-expanded={aberta}
      aria-controls={idExpansao}
      onClick={() => onAbrir(!aberta)}
    >
      <IconeDivisa className={`w-3.5 h-3.5 transition-transform duration-150 ${aberta ? 'rotate-90' : ''}`} />
    </BotaoIcone>
  );

  // Duas posições para as mesmas ações: coluna própria no computador, linha
  // inteira abaixo do nome no celular, onde "Cobrar" precisa de largura de
  // polegar. Só uma existe por vez para o leitor de tela (`display: none`).
  const acoes = (noCelular: boolean) => (
    <div className={noCelular ? 'md:hidden mt-3 flex gap-2' : 'flex justify-end gap-1.5'}>
      {/* Três pesos: cheio no próximo a cobrar, tingido em quem ainda falta
          (enche sob o cursor), contorno em quem já foi contatado hoje. */}
      <BotaoLink
        variante={jaContatado ? 'secundario' : proximo ? 'primario' : 'suave'}
        tamanho="sm"
        className={noCelular ? 'flex-1 max-md:h-11' : 'min-w-28'}
        aria-label={`${jaContatado ? 'Reenviar cobrança' : 'Cobrar'} pelo WhatsApp: ${cliente.nome}`}
        href={linkWhatsApp(cliente.telefone, mensagemConsolidada)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleEnviar}
      >
        {acabouDeRegistrar ? (
          <span className="confirma inline-flex items-center gap-1.5 text-marca-700">
            <IconeVerificar className="w-4 h-4" />
            Registrado
          </span>
        ) : (
          <>
            <IconeWhatsApp />
            {jaContatado ? 'Reenviar' : 'Cobrar'}
          </>
        )}
      </BotaoLink>

      <LinkIcone forma="contornado" rotulo="Ligar para o cliente" href={`tel:+${cliente.telefone}`}>
        <IconeTelefone />
      </LinkIcone>

      {/* Marcar pago direto só faz sentido com UM título pendente. Com
          vários, qual deles foi pago é informação que a linha não tem —
          então o botão abre a lista em vez de adivinhar. */}
      <BotaoIcone
        forma="contornado"
        rotulo={tituloUnico ? 'Marcar como pago' : 'Escolher qual título foi pago'}
        tom="marca"
        disabled={enviando || emCurso !== null}
        // Com a linha aberta, a confirmação aparece no próprio título,
        // dentro da lista; fechada, numa linha logo abaixo.
        onClick={() => (tituloUnico ? pedirConfirmacaoDePago(tituloUnico.id) : onAbrir(true))}
      >
        <IconePago />
      </BotaoIcone>

      {noCelular && expandir('contornado')}
    </div>
  );

  return (
    <>
      <tr
        // Atalho de cursor para o botão de expandir, que continua sendo o
        // caminho do teclado. Selecionar texto e clicar num botão não contam.
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a, button, input') || window.getSelection()?.toString()) return;
          onAbrir(!aberta);
        }}
        className={`group/linha cursor-pointer max-md:block linha-entra border-b border-borda last:border-0 max-md:first:border-t transition-colors duration-150 ${
          aberta ? 'bg-linha-hover' : 'hover:bg-linha-hover'
        }`}
      >
        <td className="hidden md:table-cell pl-3 pr-0 py-4 w-10 align-middle">{expandir('livre')}</td>

        <td className="max-md:block px-4 md:px-3 py-4 align-middle">
          <div className="flex items-start md:items-center gap-3">
            <span
              aria-hidden
              className="grid place-items-center w-9 h-9 shrink-0 rounded-full bg-marca-50 text-marca-800 text-legenda font-medium"
            >
              {iniciais(cliente.nome)}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={`/clientes/${cliente.id}`}
                className="text-corpo font-medium text-texto hover:text-marca-700 transition-colors [overflow-wrap:anywhere] line-clamp-2"
              >
                {cliente.nome}
              </Link>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-legenda text-texto-suave">
                {reentrada && (
                  <Badge tom="neutro" className="whitespace-normal! leading-tight!">
                    <IconeRetorno className="w-3 h-3" />
                    {rotuloReentrada(reentrada, hoje)}
                  </Badge>
                )}
                <span className="xl:hidden">{situacaoDoContato}</span>
              </div>
            </div>
            {/* No celular, valor, prazo e prioridade moram aqui: as colunas deles somem. */}
            <div className="md:hidden shrink-0 text-right">
              <span className="text-base font-medium text-texto numero whitespace-nowrap">{formatarMoeda(valorTotal)}</span>
              {quantos}
            </div>
          </div>
          <div className="md:hidden mt-2.5 pl-12 flex flex-wrap gap-1.5">
            {prazo}
            {prioridade}
            {outroAtraso}
          </div>
          {acoes(true)}
        </td>

        <td className="hidden md:table-cell px-3 py-4 align-middle text-right whitespace-nowrap">
          <span className="text-base font-medium text-texto numero">{formatarMoeda(valorTotal)}</span>
          {quantos}
        </td>

        <td className="hidden md:table-cell px-3 py-4 align-middle whitespace-nowrap">
          <div className="flex flex-col items-start gap-1.5">
            {prazo}
            {outroAtraso && <span className="pl-0.5">{outroAtraso}</span>}
            {/* Em tela média não cabe mais uma coluna: a prioridade desce para cá. */}
            <div className="xl:hidden">{prioridade}</div>
          </div>
        </td>

        <td className="hidden xl:table-cell px-3 py-4 align-middle whitespace-nowrap">
          {prioridade}
        </td>

        <td className="hidden xl:table-cell px-3 py-4 align-middle text-legenda text-texto-suave whitespace-nowrap">
          {contato?.hoje ? (
            <span className="inline-flex items-center gap-1.5 font-normal text-marca-700">
              <IconeVerificar className="w-3 h-3" />
              {comMaiuscula(contato.rotulo)}
            </span>
          ) : contato ? (
            comMaiuscula(contato.rotulo)
          ) : (
            <span title="Sem contato nestes títulos">Sem contato</span>
          )}
        </td>

        <td className="hidden md:table-cell pl-3 pr-5 py-4 align-middle">{acoes(false)}</td>
      </tr>

      {confirmacaoNaLinha && tituloUnico && (
        <tr className="max-md:block border-b border-borda bg-linha-hover">
          <td colSpan={7} className="max-md:block px-4 md:px-3 py-2.5 md:pl-13">
            <ConfirmacaoDePago
              valor={tituloUnico.valor}
              registrando={emCurso === tituloUnico.id}
              onConfirmar={() => marcar(tituloUnico.id, 'pago')}
              onCancelar={() => setConfirmandoPago(null)}
            />
          </td>
        </tr>
      )}

      {(erro || enviando) && (
        <tr className="max-md:block border-b border-borda bg-linha-hover">
          <td colSpan={7} className="max-md:block px-4 md:px-3 pb-2.5 pt-1 md:pl-13">
            <p
              role={erro ? 'alert' : 'status'}
              className={`text-corpo ${erro ? 'text-risco-600' : 'text-texto-suave'}`}
            >
              {erro || 'Registrando envio…'}
            </p>
          </td>
        </tr>
      )}

      {aberta && (
        <tr id={idExpansao} className="max-md:block border-b border-borda bg-superficie-sutil">
          <td colSpan={7} className="max-md:block px-4 md:px-3 py-4 md:pl-13 md:pr-4">
            <div className="space-y-4 motion-safe:animate-entrar">
              {/* A mensagem é o entregável do produto: é o texto que vai ser
                  enviado. Some da linha para caber na tabela, mas não pode
                  sumir do produto — e o botão de envio mora ao lado dela. */}
              <div>
                <p className="text-legenda text-texto-suave font-normal mb-1.5">
                  Mensagem que será enviada
                </p>
                <p className="text-corpo text-texto leading-relaxed border-l-2 border-borda-forte pl-3 max-w-3xl">
                  {mensagemConsolidada}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <BotaoLink
                    variante="primario"
                    tamanho="sm"
                    href={linkWhatsApp(cliente.telefone, mensagemConsolidada)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleEnviar}
                  >
                    <IconeWhatsApp className="w-3.5 h-3.5" />
                    {enviado ? 'Enviar de novo' : 'Enviar pelo WhatsApp'}
                  </BotaoLink>
                  <BotaoLink variante="secundario" tamanho="sm" href={`tel:+${cliente.telefone}`}>
                    <IconeTelefone className="w-3.5 h-3.5" />
                    Ligar
                    <span className="numero text-texto-suave">{formatarTelefone(cliente.telefone)}</span>
                  </BotaoLink>
                </div>
              </div>

              <div>
                <p className="text-legenda text-texto-suave font-normal mb-1.5">
                  {titulos.length === 1 ? 'Título em aberto' : 'Títulos em aberto'}
                </p>
                <ul className="space-y-1.5 max-w-3xl">
                  {titulos.map((t) => {
                    const resolvido = resolvidos[t.id];
                    const reentradaDoTitulo = rotuloReentrada(t, hoje);
                    return (
                      <li key={t.id} className="bg-superficie border border-borda rounded-md">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                            <span
                              className={`text-corpo font-normal numero ${
                                resolvido ? 'text-texto-fraco line-through' : 'text-texto'
                              }`}
                            >
                              {formatarMoeda(t.valor)}
                            </span>
                            <span className="text-legenda text-texto-suave">
                              venc. <span className="numero">{formatarData(t.data_vencimento)}</span>
                              {t.numero_nota && (
                                <>
                                  {' · nota '}
                                  <span className="numero break-all">{t.numero_nota}</span>
                                </>
                              )}
                            </span>
                            {resolvido ? (
                              <Badge tom={resolvido === 'pago' ? 'marca' : 'neutro'}>
                                {ROTULO_RESOLVIDO[resolvido]}
                              </Badge>
                            ) : (
                              <Badge tom={tomDoPrazo(t.diasAtraso)}>{rotuloVencimento(t.diasAtraso)}</Badge>
                            )}
                            {!resolvido && reentradaDoTitulo && (
                              <Badge tom="neutro">
                                <IconeRetorno className="w-3 h-3" />
                                {reentradaDoTitulo}
                              </Badge>
                            )}
                          </div>

                          {!resolvido && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              <BotaoIcone
                                rotulo="Marcar como pago"
                                tom="marca"
                                disabled={emCurso !== null}
                                onClick={() => pedirConfirmacaoDePago(t.id)}
                                className={
                                  confirmandoPago === t.id ? 'bg-marca-50 text-marca-700 border-marca-200' : ''
                                }
                              >
                                <IconePago />
                              </BotaoIcone>
                              <BotaoIcone
                                rotulo="Registrar promessa de pagamento"
                                aria-expanded={pedindoPromessa === t.id}
                                disabled={emCurso !== null}
                                onClick={() => alternarPromessa(t.id)}
                              >
                                <IconePromessa />
                              </BotaoIcone>
                              <BotaoIcone
                                rotulo="Marcar como sem resposta"
                                disabled={emCurso !== null}
                                onClick={() => marcar(t.id, 'sem_resposta')}
                              >
                                <IconeSemResposta />
                              </BotaoIcone>
                            </div>
                          )}
                        </div>

                        {!resolvido && confirmandoPago === t.id && (
                          <div className="border-t border-borda px-3 py-2.5">
                            <ConfirmacaoDePago
                              valor={t.valor}
                              registrando={emCurso === t.id}
                              onConfirmar={() => marcar(t.id, 'pago')}
                              onCancelar={() => setConfirmandoPago(null)}
                            />
                          </div>
                        )}

                        {!resolvido && pedindoPromessa === t.id && (
                          <FormularioPromessa
                            idCampo={`promessa-${t.id}`}
                            valor={t.valor}
                            data={datasPromessa[t.id] ?? ''}
                            registrando={emCurso === t.id}
                            onMudarData={(data) => setDatasPromessa((d) => ({ ...d, [t.id]: data }))}
                            onRegistrar={() => marcar(t.id, 'promessa', datasPromessa[t.id])}
                            onCancelar={() => setPedindoPromessa(null)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function cancelarComEsc(onCancelar: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Escape') onCancelar();
  };
}

/**
 * "Pago" é o único estado terminal: tira o título da fila de vez, e a
 * interface não oferece como desfazer. Até aqui ele era um clique num ícone
 * colado ao do WhatsApp. Agora pede um segundo clique, num botão que diz o
 * valor — e que fica em outro lugar, para que um clique duplo no ícone não
 * confirme sozinho. Promessa e sem resposta não pedem: são pausas, e o título
 * volta sozinho.
 */
function ConfirmacaoDePago({
  valor,
  registrando,
  onConfirmar,
  onCancelar,
}: {
  valor: number;
  registrando: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Confirmar pagamento"
      onKeyDown={cancelarComEsc(onCancelar)}
      className="flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      <p className="text-corpo text-texto">
        Registrar pagamento de <span className="numero font-medium">{formatarMoeda(valor)}</span>?{' '}
        <span className="text-texto-suave">O título sai da fila de vez.</span>
      </p>
      <div className="flex items-center gap-1.5">
        <Botao tamanho="sm" variante="primario" autoFocus carregando={registrando} onClick={onConfirmar}>
          {registrando ? 'Registrando…' : 'Confirmar pagamento'}
        </Botao>
        <Botao tamanho="sm" variante="sutil" disabled={registrando} onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
    </div>
  );
}

function FormularioPromessa({
  idCampo,
  valor,
  data,
  registrando,
  onMudarData,
  onRegistrar,
  onCancelar,
}: {
  idCampo: string;
  valor: number;
  data: string;
  registrando: boolean;
  onMudarData: (data: string) => void;
  onRegistrar: () => void;
  onCancelar: () => void;
}) {
  // Só aparece depois de um clique, então calcular "hoje" aqui não arrisca
  // divergência entre servidor e navegador na hidratação. É o dia no fuso da
  // empresa, não no do computador, e continua certo com a página aberta de um
  // dia para o outro.
  const hoje = dataLocalISO(new Date());
  // Data no passado faria o título voltar à fila na hora, como "promessa
  // vencida", e o registro diria que o cliente prometeu algo que já venceu.
  const noPassado = data !== '' && data < hoje;

  return (
    <div
      role="group"
      aria-label="Registrar promessa de pagamento"
      onKeyDown={cancelarComEsc(onCancelar)}
      className="border-t border-borda px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      <label htmlFor={idCampo} className="text-corpo text-texto">
        Pagamento de <span className="numero font-medium">{formatarMoeda(valor)}</span> prometido para
      </label>
      <input
        id={idCampo}
        type="date"
        min={hoje}
        value={data}
        autoFocus
        onChange={(e) => onMudarData(e.target.value)}
        aria-invalid={noPassado || undefined}
        aria-describedby={noPassado ? `${idCampo}-erro` : undefined}
        className="h-8 border border-borda-forte rounded-md px-2 text-corpo bg-superficie text-texto numero"
      />
      <div className="flex items-center gap-1.5">
        <Botao
          tamanho="sm"
          variante="primario"
          disabled={!data || noPassado}
          carregando={registrando}
          onClick={onRegistrar}
        >
          {registrando ? 'Registrando…' : 'Registrar promessa'}
        </Botao>
        <Botao tamanho="sm" variante="sutil" disabled={registrando} onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
      {noPassado && (
        <p id={`${idCampo}-erro`} className="w-full text-legenda text-risco-600">
          A data precisa ser hoje ou depois.
        </p>
      )}
    </div>
  );
}
