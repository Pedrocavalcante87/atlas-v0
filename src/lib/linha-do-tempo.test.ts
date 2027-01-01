import { describe, it, expect } from 'vitest';
import {
  montarLinhaDoTempo,
  lerLeituraDoLote,
  type LoteParaLinhaDoTempo,
  type TituloParaLinhaDoTempo,
} from './linha-do-tempo';

const TITULO: TituloParaLinhaDoTempo = {
  valor: 1500,
  data_vencimento: '2026-12-01',
  status: 'aberto',
  resolvido_em: null,
  criado_em: '2026-12-02T12:00:00',
  importacao_id: 'lote-aaaa-1111',
  importacao_linha: 37,
};

const LOTE: LoteParaLinhaDoTempo = {
  id: 'lote-aaaa-1111',
  arquivo_nome: 'contas-dezembro.csv',
  status: 'confirmada',
  criado_em: '2026-12-02T11:00:00+00:00',
  confirmada_em: '2026-12-02T11:05:00+00:00',
  desfeita_em: null,
  leitura: {
    colunas: { nome: 'Cliente', telefone: 'Celular', valor: 'Saldo', data_vencimento: 'Vencto' },
    origem: 'informado',
    assinatura: 'celular|cliente|saldo|vencto',
    separador: ';',
    valor: { convencao: 'br', conflito: false },
    data: { ordem: 'dmy', provada: true },
  },
};

const tudo = (l: ReturnType<typeof montarLinhaDoTempo>) =>
  l.eventos.flatMap((e) => [e.titulo, ...e.detalhes, ...e.fontes]).join('\n');

describe('montarLinhaDoTempo — origem', () => {
  it('mostra arquivo, linha, mapeamento escolhido e leitura de valor e data', () => {
    const l = montarLinhaDoTempo(TITULO, [], LOTE, 14);
    const texto = tudo(l);
    expect(l.eventos[0].titulo).toBe('Importado de planilha');
    expect(texto).toContain('Arquivo "contas-dezembro.csv", linha 37.');
    expect(texto).toContain('escolhidas na tela de importação');
    expect(texto).toContain('Nome do cliente ← coluna "Cliente"');
    expect(texto).toContain('Telefone (WhatsApp) ← coluna "Celular"');
    expect(texto).toContain('padrão brasileiro');
    expect(texto).toContain('dia primeiro (DD/MM/AAAA), provado pela coluna');
    expect(texto).toMatch(/Gravado como R\$\s1\.500,00, vencimento 01\/12\/2026\./);
    expect(l.eventos[0].fontes.join(' ')).toContain('importacoes (lote lote-aaa)');
  });

  it('usa a confirmação como momento da importação', () => {
    const l = montarLinhaDoTempo(TITULO, [], LOTE, 14);
    expect(l.eventos[0].quando?.toISOString()).toBe('2026-12-02T11:05:00.000Z');
  });

  it('diz que a linha original não foi guardada, em vez de reconstruí-la', () => {
    const l = montarLinhaDoTempo(TITULO, [], LOTE, 14);
    expect(l.naoSabe.join('\n')).toContain('texto original da linha 37 não foi guardado');
    expect(l.naoSabe.join('\n')).toContain('nome que estava no arquivo não foi guardado');
  });

  it('número da nota: diz a célula de onde veio, ou que foi anotado depois', () => {
    const arquivo = { nome: 'Ana', telefone: '5511987654321', valor: 1500, data_vencimento: '2026-12-01' };
    const comNota = { ...TITULO, numero_nota: '21' };
    const veio = montarLinhaDoTempo(comNota, [], LOTE, 14, { ...arquivo, original: { nome: 'Ana', numero_nota: 'NF 021' } });
    expect(tudo(veio)).toContain('Número da nota = "NF 021"');
    expect(veio.naoSabe.join('\n')).not.toContain('número da nota');
    const depois = montarLinhaDoTempo(comNota, [], LOTE, 14, { ...arquivo, original: { nome: 'Ana' } });
    expect(depois.naoSabe.join('\n')).toContain('De que arquivo veio o número da nota (21)');
  });

  it('título sem lote: só o que o título tem, e a lacuna explicada', () => {
    const l = montarLinhaDoTempo({ ...TITULO, importacao_id: null, importacao_linha: null }, [], null, 14);
    expect(l.eventos).toHaveLength(1);
    expect(l.eventos[0].titulo).toBe('Título gravado no Atlas');
    expect(l.eventos[0].quando?.toISOString()).toBe('2026-12-02T12:00:00.000Z'); // criado_em sem fuso = UTC
    expect(l.naoSabe.join('\n')).toContain('antes de o Atlas registrar a origem');
  });

  it('lote apagado: diz a linha que o título guarda e que o registro sumiu', () => {
    const l = montarLinhaDoTempo({ ...TITULO, importacao_id: null }, [], null, 14);
    expect(l.naoSabe.join('\n')).toContain('aponta a linha 37, mas o registro da importação não existe mais');
  });

  it('leitura do lote indisponível: nenhum evento de origem inventado', () => {
    const l = montarLinhaDoTempo(TITULO, [], 'indisponivel', 14);
    expect(l.eventos).toHaveLength(0);
    expect(l.naoSabe[0]).toContain('não pôde ser lido agora');
  });

  it('lote desfeito: registra o desfazer e por que o título ficou', () => {
    const l = montarLinhaDoTempo(
      TITULO,
      [],
      { ...LOTE, status: 'desfeita', desfeita_em: '2026-12-10T15:00:00+00:00' },
      14,
    );
    expect(l.eventos.map((e) => e.titulo)).toEqual(['Importado de planilha', 'Importação desfeita']);
  });

  it('lote antigo sem mapeamento nem leitura: lacuna, não padrão', () => {
    const l = montarLinhaDoTempo(TITULO, [], { ...LOTE, leitura: {} }, 14);
    const texto = tudo(l);
    expect(texto).not.toContain('coluna "');
    expect(texto).not.toContain('padrão brasileiro');
    expect(l.naoSabe.join('\n')).toContain('não registrou o mapeamento');
    expect(l.naoSabe.join('\n')).toContain('não registrou a leitura');
  });

  it('mapeamento sem origem registrada não afirma como foi escolhido', () => {
    const leitura = { ...(LOTE.leitura as object), origem: undefined };
    const l = montarLinhaDoTempo(TITULO, [], { ...LOTE, leitura }, 14);
    expect(tudo(l)).toContain('(como foram escolhidas não foi registrado)');
  });
});

describe('montarLinhaDoTempo — interações e pagamento', () => {
  const interacoes = [
    { id: 'int-2222', data_envio: '2026-12-05T13:00:00', mensagem_enviada: 'Oi Ana, ...', resultado: 'promessa' },
    { id: 'int-1111', data_envio: '2026-12-03T13:00:00', mensagem_enviada: 'Oi Ana!', resultado: null },
  ];

  it('ordena por data e mostra o texto montado pelo Atlas', () => {
    const l = montarLinhaDoTempo(TITULO, interacoes, LOTE, 14);
    expect(l.eventos.map((e) => e.titulo)).toEqual([
      'Importado de planilha',
      'Mensagem aberta no WhatsApp',
      'Cobrança registrada · resultado: prometeu pagar',
    ]);
    expect(l.eventos[1].detalhes[0]).toBe('Texto montado pelo Atlas: "Oi Ana!"');
  });

  it('não afirma que a mensagem foi enviada nem para qual número', () => {
    const l = montarLinhaDoTempo(TITULO, interacoes, LOTE, 14);
    const naoSabe = l.naoSabe.join('\n');
    expect(naoSabe).toContain('envio acontece fora dele');
    expect(naoSabe).toContain('para qual número e com qual nome');
    expect(naoSabe).toContain('Quando os resultados antigos foram marcados');
  });

  it('pago entra pela data de resolvido_em', () => {
    const l = montarLinhaDoTempo(
      { ...TITULO, status: 'pago', resolvido_em: '2026-12-06T10:00:00+00:00' },
      interacoes,
      LOTE,
      14,
    );
    const ultimo = l.eventos[l.eventos.length - 1];
    expect(ultimo.titulo).toBe('Marcado como pago');
    expect(ultimo.fontes).toEqual(['titulos.resolvido_em']);
  });

  it('sempre diz que não sabe quem fez', () => {
    expect(montarLinhaDoTempo(TITULO, [], LOTE, 14).naoSabe.at(-1)).toContain('Quem fez cada passo');
  });
});

describe('montarLinhaDoTempo — cálculo de hoje', () => {
  it('atraso longo: mostra a conta da prioridade', () => {
    const c = montarLinhaDoTempo(TITULO, [], LOTE, 14).calculo!;
    expect(c.linhas[0]).toBe('Vencimento 01/12/2026: 14 dias em atraso.');
    expect(c.linhas[1]).toBe('Mais de 7 dias de atraso: atraso longo.');
    expect(c.linhas[2]).toMatch(/14 × R\$\s1\.500,00 = 21\.000\./);
    expect(c.linhas.at(-1)).toContain('Calculado agora');
  });

  it('atraso leve e preventivo usam as mesmas faixas da fila', () => {
    expect(montarLinhaDoTempo(TITULO, [], LOTE, 3).calculo!.linhas[1]).toContain('atraso leve');
    const prev = montarLinhaDoTempo(TITULO, [], LOTE, -2).calculo!;
    expect(prev.linhas[0]).toContain('vence em 2 dias');
    expect(prev.linhas[1]).toContain('preventivo');
    expect(prev.linhas[2]).toContain('não tem pontuação');
    expect(montarLinhaDoTempo(TITULO, [], LOTE, -10).calculo!.linhas[1]).toContain('fora da lista do dia');
  });

  it('título pago não tem cálculo de prioridade', () => {
    expect(montarLinhaDoTempo({ ...TITULO, status: 'pago' }, [], LOTE, 14).calculo).toBeNull();
  });
});

describe('lerLeituraDoLote', () => {
  it('ignora forma inesperada em vez de assumir padrão', () => {
    const vazio = { colunas: null, origem: null, valor: null, data: null, provas: { valor: null, data: null } };
    expect(lerLeituraDoLote(null)).toEqual(vazio);
    expect(lerLeituraDoLote({ valor: { convencao: 'xx', conflito: false }, data: 'dmy', provas: { valor: 3 } })).toEqual(vazio);
  });
});

describe('montarLinhaDoTempo — fotografia (migration-05)', () => {
  const LINHA = {
    nome: 'Ana Souza',
    telefone: '5511999998888',
    valor: 1500,
    data_vencimento: '2026-12-01',
    original: { nome: 'Ana Souza', telefone: '(11) 99999-8888', valor: '1.500,00', data_vencimento: '01/12/2026' },
  };
  const LOTE_COM_PROVA = {
    ...LOTE,
    leitura: {
      ...(LOTE.leitura as object),
      provas: { valor: { linha: 12, celula: '2.350,90' }, data: { linha: 5, celula: '25/11/2026' } },
    },
  };

  it('mostra as células como vieram, pelo nome da coluna, e a linha interpretada', () => {
    const l = montarLinhaDoTempo(TITULO, [], LOTE_COM_PROVA, 14, LINHA);
    const texto = tudo(l);
    expect(texto).toContain('No arquivo: "Cliente" = "Ana Souza"; "Celular" = "(11) 99999-8888"; "Saldo" = "1.500,00"; "Vencto" = "01/12/2026".');
    expect(texto).toContain('Lido como: Ana Souza, telefone +55 11 99999-8888');
    expect(texto).toContain('importacao_linhas.original');
    expect(l.naoSabe.join('\n')).not.toContain('texto original');
    expect(l.naoSabe.join('\n')).not.toContain('nome que estava no arquivo');
  });

  it('cita a célula que provou a leitura de valor e de data', () => {
    const texto = tudo(montarLinhaDoTempo(TITULO, [], LOTE_COM_PROVA, 14, LINHA));
    expect(texto).toContain('(a linha 12 tinha "2.350,90")');
    expect(texto).toContain('(a linha 5 tinha "25/11/2026")');
  });

  it('linha guardada sem as células originais: mostra a interpretada e diz o que falta', () => {
    const l = montarLinhaDoTempo(TITULO, [], LOTE, 14, { ...LINHA, original: null });
    expect(tudo(l)).toContain('Lido como: Ana Souza');
    expect(l.naoSabe.join('\n')).toContain('células como vieram no arquivo não foi guardado');
  });

  it('linha indisponível não vira "não guardada"', () => {
    const l = montarLinhaDoTempo(TITULO, [], LOTE, 14, 'indisponivel');
    expect(l.naoSabe.join('\n')).toContain('A linha do arquivo não pôde ser lida agora');
    expect(l.naoSabe.join('\n')).not.toContain('não foi guardado');
  });

  const ENVIO = {
    id: 'int-3333',
    data_envio: '2026-12-15T13:00:00',
    mensagem_enviada: 'Oi Ana!',
    resultado: null,
    resultado_em: null,
    telefone_destino: '5511999998888',
    nome_destino: 'Ana Souza',
    link_aberto: 'https://wa.me/5511999998888?text=Oi%20Ana!',
    valor: 1500,
    data_vencimento: '2026-12-01',
    categoria: 'atraso_longo',
    dias_atraso: 14,
    regra_versao: 1,
  };

  it('envio com fotografia: número, nome e cálculo do momento', () => {
    const l = montarLinhaDoTempo(TITULO, [ENVIO], LOTE, 20, LINHA);
    const envio = l.eventos.find((e) => e.titulo === 'Mensagem aberta no WhatsApp')!;
    expect(envio.detalhes[0]).toBe('WhatsApp aberto para +55 11 99999-8888, cliente "Ana Souza" no cadastro naquele momento.');
    expect(envio.detalhes[1]).toMatch(/Naquele momento: R\$\s1\.500,00, vencimento 01\/12\/2026, 14 dias em atraso, atraso longo \(regra versão 1\)\./);
    expect(l.naoSabe.join('\n')).not.toContain('para qual número');
  });

  it('link que aponta para outro número é sinalizado', () => {
    const l = montarLinhaDoTempo(TITULO, [{ ...ENVIO, link_aberto: 'https://wa.me/5511888887777?text=x' }], LOTE, 20);
    expect(tudo(l)).toContain('Atenção: o link aberto apontava para +55 11 88888-7777, diferente do cadastro.');
  });

  it('resultado com resultado_em vira um segundo momento', () => {
    const l = montarLinhaDoTempo(
      TITULO,
      [{ ...ENVIO, resultado: 'promessa', resultado_em: '2026-12-16T10:00:00+00:00' }],
      LOTE,
      20,
    );
    expect(l.eventos.map((e) => e.titulo)).toEqual([
      'Importado de planilha',
      'Mensagem aberta no WhatsApp',
      'Resultado marcado: prometeu pagar',
    ]);
    expect(l.naoSabe.join('\n')).not.toContain('resultados antigos');
  });

  it('resultado marcado sem envio não aparece como mensagem aberta', () => {
    const l = montarLinhaDoTempo(
      TITULO,
      [{ id: 'int-4444', data_envio: '2026-12-16T10:00:00', mensagem_enviada: 'Oi', resultado: 'pago', resultado_em: '2026-12-16T10:00:00+00:00' }],
      LOTE,
      20,
    );
    expect(l.eventos.map((e) => e.titulo)).toEqual(['Importado de planilha', 'Resultado marcado: pago']);
    expect(l.naoSabe.join('\n')).not.toContain('para qual número');
  });
});
