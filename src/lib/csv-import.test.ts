import { describe, it, expect } from 'vitest';
import {
  provaDoPerfilDeValor,
  provaDoPerfilDeData,
  normalizarValor,
  motivoValorRecusado,
  normalizarData,
  motivoDataRecusada,
  perfilarColunaValor,
  perfilarColunaData,
  descreverLeitura,
  limparTelefone,
  telefoneComFormaBrasileira,
  validarTelefone,
  detectarMapeamentoColunas,
  dataEmFaixaRazoavel,
  validarLinhaRecebida,
  clientesParaUpsert,
  planejarImportacao,
  removerJaExistentes,
  emLotes,
  type LinhaImportacao,
  type TituloExistente,
} from './csv-import';

describe('normalizarValor', () => {
  it('aceita número simples sem separador', () => {
    expect(normalizarValor('1500')).toBe(1500);
  });

  it('aceita vírgula decimal', () => {
    expect(normalizarValor('1500,00')).toBe(1500);
  });

  it('aceita ponto decimal', () => {
    expect(normalizarValor('1500.00')).toBe(1500);
  });

  it('aceita formato BR com milhar (ponto) e decimal (vírgula)', () => {
    expect(normalizarValor('1.500,00')).toBe(1500);
  });

  it('aceita formato US com milhar (vírgula) e decimal (ponto)', () => {
    expect(normalizarValor('1,500.00')).toBe(1500);
  });

  it('remove símbolo de moeda R$', () => {
    expect(normalizarValor('R$ 1.500,00')).toBe(1500);
  });

  it('remove símbolo de moeda $', () => {
    expect(normalizarValor('$ 1,500.00')).toBe(1500);
  });

  it('vírgula com três dígitos é ambígua sozinha; só a coluna US a torna milhar', () => {
    expect(normalizarValor('1,500')).toBeNaN();
    expect(normalizarValor('1,500', 'us')).toBe(1500);
  });

  // Dois ou mais pontos não têm leitura alternativa: não existe número com duas
  // partes decimais. Antes, parseFloat parava no segundo ponto e R$ 1.234.567
  // virava R$ 1,23.
  it('lê múltiplos pontos como separador de milhar', () => {
    expect(normalizarValor('1.234.567')).toBe(1234567);
    expect(normalizarValor('12.345.678')).toBe(12345678);
    expect(normalizarValor('R$ 1.234.567')).toBe(1234567);
  });

  it('não confunde ponto decimal com milhar quando há um ponto só', () => {
    // Guarda contra uma correção "esperta" demais que passasse a limpar todo
    // ponto: aqui a leitura decimal é a única razoável (milhar tem 3 dígitos).
    expect(normalizarValor('1500.00')).toBe(1500);
    expect(normalizarValor('1500.5')).toBe(1500.5);
  });

  // O §5.3 do PLANEJAMENTO.md: "1.500" é mil e quinhentos em BR e um e meio em
  // US. Antes o sistema assumia decimal e gravava R$ 1,50 em silêncio. Agora
  // recusa, porque número de dinheiro não se inventa — e recusar não escolhe
  // convenção nenhuma, então a decisão por coluna da Fase 1 segue possível.
  it('recusa valor ambíguo (um ponto, exatamente três dígitos)', () => {
    expect(normalizarValor('1.500')).toBeNaN();
    expect(normalizarValor('2.850')).toBeNaN();
    expect(normalizarValor('R$ 1.500')).toBeNaN();
  });

  it('recusa formato que não é milhar nem decimal', () => {
    // Grupos de tamanhos diferentes: limpar os pontos daria 150000, inventado.
    expect(normalizarValor('1.500.00')).toBeNaN();
    expect(normalizarValor('1.23.456')).toBeNaN();
  });

  it('continua aceitando o que é inequívoco', () => {
    expect(normalizarValor('1500')).toBe(1500);
    expect(normalizarValor('1.500,00')).toBe(1500);
    expect(normalizarValor('1,500.00')).toBe(1500);
    expect(normalizarValor('1.234.567')).toBe(1234567);
  });
});

describe('motivoValorRecusado', () => {
  it('explica a ambiguidade e diz como resolver', () => {
    const m = motivoValorRecusado('1.500');
    expect(m).toContain('ambíguo');
    expect(m).toContain('1.500,00'); // a saída sugerida com centavos
    expect(m).toContain('1500');     // a saída sugerida sem separador
  });

  it('distingue formato não reconhecido de ambiguidade', () => {
    expect(motivoValorRecusado('1.500.00')).toContain('não reconhecido');
    expect(motivoValorRecusado('1.500.00')).not.toContain('ambíguo');
  });

  it('cai no motivo genérico para lixo', () => {
    expect(motivoValorRecusado('abc')).toContain('Valor inválido');
    expect(motivoValorRecusado('')).toContain('Valor em branco');
  });
});

describe('normalizarData', () => {
  it('aceita AAAA-MM-DD (já normalizado)', () => {
    expect(normalizarData('2025-08-15')).toBe('2025-08-15');
  });

  it('converte DD/MM/AAAA', () => {
    expect(normalizarData('15/08/2025')).toBe('2025-08-15');
  });

  it('converte DD-MM-AAAA', () => {
    expect(normalizarData('15-08-2025')).toBe('2025-08-15');
  });

  it('converte DD.MM.AAAA', () => {
    expect(normalizarData('15.08.2025')).toBe('2025-08-15');
  });

  it('converte AAAA/MM/DD', () => {
    expect(normalizarData('2025/08/15')).toBe('2025-08-15');
  });

  it('converte AAAAMMDD compacto', () => {
    expect(normalizarData('20250815')).toBe('2025-08-15');
  });

  it('preserva zero à esquerda em dia/mês de um dígito', () => {
    expect(normalizarData('5/8/2025')).toBe('2025-08-05');
  });

  it('retorna null para formato não reconhecido', () => {
    expect(normalizarData('15 de agosto de 2025')).toBeNull();
    expect(normalizarData('não é uma data')).toBeNull();
    expect(normalizarData('')).toBeNull();
  });

  // Arquivo em formato americano (MM/DD/AAAA). Antes isto virava "2026-25-10"
  // — mês 25 — e era recusado adiante com o motivo errado ("mais de 5 anos no
  // passado ou no futuro"), mandando o usuário caçar um problema inexistente.
  it('recusa mês fora de 1-12 em vez de produzir data impossível', () => {
    expect(normalizarData('10/25/2026')).toBeNull();
    expect(normalizarData('10-25-2026')).toBeNull();
    expect(normalizarData('10.25.2026')).toBeNull();
  });

  it('recusa dia fora de 1-31', () => {
    expect(normalizarData('32/10/2026')).toBeNull();
    expect(normalizarData('00/10/2026')).toBeNull();
  });

  it('recusa mês zero', () => {
    expect(normalizarData('15/00/2026')).toBeNull();
  });

  // O formato ano-primeiro também chegava intacto se o texto "parecesse" certo.
  it('recusa data impossível mesmo já em AAAA-MM-DD', () => {
    expect(normalizarData('2026-25-10')).toBeNull();
    expect(normalizarData('2026-13-01')).toBeNull();
    expect(normalizarData('2026/25/10')).toBeNull();
    expect(normalizarData('20262510')).toBeNull();
  });

  // Limite de irredutibilidade: com dia e mês ambos <= 12 as duas leituras são
  // válidas e a célula sozinha não decide. Continua entrando como DD/MM — só a
  // coluna inteira pode provar o contrário (PLANEJAMENTO.md §5.3, Fase 1).
  it('ainda lê DD/MM quando as duas leituras são possíveis', () => {
    expect(normalizarData('03/04/2026')).toBe('2026-04-03');
  });
});

describe('limparTelefone', () => {
  it('remove caracteres não numéricos', () => {
    expect(limparTelefone('(11) 99999-0000')).toBe('5511999990000');
  });

  it('não duplica o 55 se já presente', () => {
    expect(limparTelefone('5511999990000')).toBe('5511999990000');
  });

  it('adiciona 55 quando ausente', () => {
    expect(limparTelefone('11999990000')).toBe('5511999990000');
  });

  // 55 é o DDD de Santa Maria/RS. Um celular de lá começa com 55 e NÃO tem DDI
  // — antes era lido como se tivesse, ia ao banco sem país, passava a validação
  // de 10-15 dígitos e o link wa.me apontava para outro número.
  it('adiciona DDI a número do DDD 55 (não confunde DDD com DDI)', () => {
    expect(limparTelefone('(55) 99999-8888')).toBe('5555999998888');
    expect(limparTelefone('55999998888')).toBe('5555999998888');
  });

  it('adiciona DDI a fixo do DDD 55 (10 dígitos)', () => {
    expect(limparTelefone('5533334444')).toBe('555533334444');
  });

  it('preserva número que já tem DDI, com 12 ou 13 dígitos', () => {
    expect(limparTelefone('5511999990000')).toBe('5511999990000'); // celular, 13
    expect(limparTelefone('551133334444')).toBe('551133334444');   // fixo, 12
  });
});

describe('validarTelefone', () => {
  it('aceita celular e fixo, com ou sem DDI e pontuação', () => {
    expect(validarTelefone('(11) 98765-4321')).toEqual({ ok: true, telefone: '5511987654321' });
    expect(validarTelefone('+55 21 99876-5432')).toEqual({ ok: true, telefone: '5521998765432' });
    expect(validarTelefone('(41) 3322-1100')).toEqual({ ok: true, telefone: '554133221100' });
    expect(validarTelefone('55 31 98888-7777').ok).toBe(true);
  });

  it('aceita o DDD 55 (Santa Maria/RS) sem confundir com DDI', () => {
    expect(validarTelefone('(55) 99999-8888')).toEqual({ ok: true, telefone: '5555999998888' });
    expect(validarTelefone('5533334444')).toEqual({ ok: true, telefone: '555533334444' });
  });

  // O defeito: `limparTelefone` prefixava 55 e o total (10 ou 11) passava no
  // teste de 10-15 dígitos, então o 55 virava um DDD que ninguém informou.
  it('recusa celular e fixo SEM DDD, dizendo que falta o DDD', () => {
    for (const raw of ['9999-1111', '99999-8888', '33334444', '9 8765 4321']) {
      const r = validarTelefone(raw);
      expect(r.ok, raw).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/sem DDD/);
    }
  });

  it('recusa comprimento que não é de número brasileiro', () => {
    for (const raw of ['119876543', '1198765432100', '1234567890123456', '551198765432100']) {
      expect(validarTelefone(raw).ok, raw).toBe(false);
    }
  });

  it('recusa DDD com zero (prefixo de tronco "011" ou DDD inexistente)', () => {
    expect(validarTelefone('011 98765-4321').ok).toBe(false);
    expect(validarTelefone('(01) 98765-4321').ok).toBe(false);
    expect(validarTelefone('(10) 98765-4321').ok).toBe(false);
  });

  it('recusa celular de 11 dígitos que não começa em 9', () => {
    expect(validarTelefone('(11) 88765-4321').ok).toBe(false);
  });

  it('dois números na célula: usa o primeiro celular completo e avisa que escolheu', () => {
    const celular = { ok: true, telefone: '5511987654321', escolhidoEntreVarios: true };
    for (const raw of [
      '(11) 98765-4321 / (11) 3322-1100',
      '(11) 3322-1100 / (11) 98765-4321',
      '(11) 98765-4321/(21) 99876-5432',
      '11987654321;1133221100',
      '11 98765-4321 ou 11 3322-1100',
      '(11) 98765-4321 e (11) 3322-1100',
      '(11) 98765-4321 (11) 3322-1100',
      '+55 11 98765-4321 +55 11 3322-1100',
      '11 98765-4321 - 11 3322-1100',
      '(11) 98765 - 4321 / (11) 3322 - 1100',
      '(11) 98765-4321\n(11) 3322-1100',
      '(11) 98765-4321 / 4322',
    ]) {
      expect(validarTelefone(raw), raw).toEqual(celular);
    }
  });

  it('dois números sem celular completo: usa o fixo, sem completar o DDD do outro', () => {
    expect(validarTelefone('(11) 3322-1100 / 98765-4321')).toEqual({
      ok: true,
      telefone: '551133221100',
      escolhidoEntreVarios: true,
    });
  });

  it('o mesmo número duas vezes não é escolha', () => {
    expect(validarTelefone('(11) 98765-4321 / 11987654321')).toEqual({ ok: true, telefone: '5511987654321' });
  });

  it('nunca junta pedaços de números diferentes', () => {
    // Juntos, os 11 dígitos teriam a forma de um celular do DDD 99.
    for (const raw of ['99912-3456/78', '3322-1100 / 98765-4321', '99912-3456 ou 78']) {
      const r = validarTelefone(raw);
      expect(r.ok, raw).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/^Mais de um telefone e nenhum completo — "/);
    }
  });

  it('separador dentro de um número só continua sendo um número só', () => {
    for (const raw of ['11/98765-4321', '(11) 98765 - 4321', '+55 (11) 98765 - 4321', '+55 (11) 98765-4321', '(11) 98765-4321 / João']) {
      expect(validarTelefone(raw), raw).toEqual({ ok: true, telefone: '5511987654321' });
    }
  });

  it('recusa texto sem dígitos', () => {
    const r = validarTelefone('sem telefone');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/Telefone inválido/);
  });
});

describe('telefoneComFormaBrasileira', () => {
  it('só aceita 55 + DDD + 8 ou 9 dígitos', () => {
    expect(telefoneComFormaBrasileira('5511987654321')).toBe(true);
    expect(telefoneComFormaBrasileira('551133334444')).toBe(true);
    expect(telefoneComFormaBrasileira('5511987654')).toBe(false); // 10
    expect(telefoneComFormaBrasileira('55119876543210')).toBe(false); // 14
    expect(telefoneComFormaBrasileira('1198765432100')).toBe(false); // sem 55
  });
});

describe('detectarMapeamentoColunas', () => {
  it('reconhece nomes de coluna canônicos', () => {
    const { mapping } = detectarMapeamentoColunas(['nome', 'telefone', 'valor', 'data_vencimento']);
    expect(mapping.nome).toBe('nome');
    expect(mapping.telefone).toBe('telefone');
    expect(mapping.valor).toBe('valor');
    expect(mapping.data_vencimento).toBe('data_vencimento');
  });

  it('reconhece aliases comuns de ERPs (sacado, celular, vl_titulo, vencimento)', () => {
    const { mapping } = detectarMapeamentoColunas(['sacado', 'celular', 'vl_titulo', 'vencimento']);
    expect(mapping.nome).toBe('sacado');
    expect(mapping.telefone).toBe('celular');
    expect(mapping.valor).toBe('vl_titulo');
    expect(mapping.data_vencimento).toBe('vencimento');
  });

  it('normaliza header com espaços, maiúsculas e pontuação antes de comparar', () => {
    const { mapping } = detectarMapeamentoColunas(['NOME COMPLETO', 'CLIENTE']);
    // "nome completo" normaliza pra "nome_completo", que não é alias — mas
    // "CLIENTE" normaliza pra "cliente", que é.
    expect(mapping.nome).toBe('CLIENTE');
  });

  it('retorna null para campo sem coluna correspondente', () => {
    const { mapping } = detectarMapeamentoColunas(['coluna_irrelevante']);
    expect(mapping.nome).toBeNull();
    expect(mapping.valor).toBeNull();
  });
});

describe('dataEmFaixaRazoavel', () => {
  it('aceita data de hoje', () => {
    const hoje = new Date().toISOString().split('T')[0];
    expect(dataEmFaixaRazoavel(hoje)).toBe(true);
  });

  it('rejeita data absurdamente no passado (provável erro de coluna)', () => {
    expect(dataEmFaixaRazoavel('1900-01-01')).toBe(false);
  });

  it('rejeita data absurdamente no futuro', () => {
    expect(dataEmFaixaRazoavel('2999-01-01')).toBe(false);
  });
});

describe('validarLinhaRecebida', () => {
  const linhaValida = {
    linha: 2,
    nome: 'João Silva',
    telefone: '5511999990000',
    valor: 150.5,
    dataVencimento: new Date().toISOString().split('T')[0],
  };

  it('recusa telefone sem a forma de número brasileiro, mesmo vindo já com 55 (corpo forjado ou lote antigo)', () => {
    for (const telefone of ['5599991111', '55999998888', '5511987654', '551198765432100']) {
      const r = validarLinhaRecebida({ ...linhaValida, telefone });
      expect(r.ok, telefone).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/Telefone/);
    }
  });

  it('aceita uma linha bem formada', () => {
    const resultado = validarLinhaRecebida(linhaValida);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) expect(resultado.linha).toEqual(linhaValida);
  });

  it('rejeita entrada que não é objeto', () => {
    expect(validarLinhaRecebida(null).ok).toBe(false);
    expect(validarLinhaRecebida('string').ok).toBe(false);
    expect(validarLinhaRecebida(42).ok).toBe(false);
  });

  it('rejeita nome vazio', () => {
    expect(validarLinhaRecebida({ ...linhaValida, nome: '' }).ok).toBe(false);
  });

  it('rejeita nome absurdamente longo', () => {
    expect(validarLinhaRecebida({ ...linhaValida, nome: 'x'.repeat(201) }).ok).toBe(false);
  });

  it('rejeita telefone fora do formato normalizado (não numérico ou tamanho errado)', () => {
    expect(validarLinhaRecebida({ ...linhaValida, telefone: '(11) 99999-0000' }).ok).toBe(false);
    expect(validarLinhaRecebida({ ...linhaValida, telefone: '123' }).ok).toBe(false);
  });

  it('rejeita valor não numérico, zero, negativo ou acima do teto de sanidade', () => {
    expect(validarLinhaRecebida({ ...linhaValida, valor: 'não é número' }).ok).toBe(false);
    expect(validarLinhaRecebida({ ...linhaValida, valor: 0 }).ok).toBe(false);
    expect(validarLinhaRecebida({ ...linhaValida, valor: -100 }).ok).toBe(false);
    expect(validarLinhaRecebida({ ...linhaValida, valor: 10_000_000_000 }).ok).toBe(false);
  });

  it('rejeita data fora do formato ISO ou fora da faixa razoável', () => {
    expect(validarLinhaRecebida({ ...linhaValida, dataVencimento: '15/08/2025' }).ok).toBe(false);
    expect(validarLinhaRecebida({ ...linhaValida, dataVencimento: '1900-01-01' }).ok).toBe(false);
  });

  it('explica o motivo da recusa em vez de só negar', () => {
    const resultado = validarLinhaRecebida({ ...linhaValida, telefone: '123' });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.motivo).toMatch(/telefone/i);
      expect(resultado.motivo).toContain('123');
    }
  });

  it('é a defesa real contra um payload forjado no POST /confirmar', () => {
    // Simula alguém montando o request manualmente em vez de reenviar o que
    // a prévia gerou — exatamente o cenário de risco do ARCHITECTURE.md §9.
    const payloadForjado = {
      linha: 1,
      nome: 'Vítima',
      telefone: 'DROP TABLE titulos',
      valor: 999999999999,
      dataVencimento: 'amanhã',
    };
    expect(validarLinhaRecebida(payloadForjado).ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Paridade prévia × confirmação. A prévia normaliza texto cru do CSV e depois
// chama validarLinhaRecebida como portão final; a confirmação chama a mesma
// função. Estes testes cobrem o caso que antes divergia: telefones que a
// prévia aceitava (>= 8 dígitos) e a gravação recusava (10-15 dígitos), o que
// virava descarte silencioso.
// ---------------------------------------------------------------------------
describe('paridade entre prévia e confirmação', () => {
  /** Reproduz a normalização que api/upload-csv/route.ts faz antes do portão. */
  function normalizarComoPrevia(nome: string, telefoneRaw: string, valorRaw: string, dataRaw: string) {
    return {
      linha: 2,
      nome,
      telefone: limparTelefone(telefoneRaw),
      valor: normalizarValor(valorRaw),
      dataVencimento: normalizarData(dataRaw) ?? '',
    };
  }

  const hoje = new Date();
  const dataOk = `${hoje.getFullYear()}-01-15`;

  it('telefone brasileiro comum passa nos dois lados', () => {
    const linha = normalizarComoPrevia('Cliente', '(11) 99999-0000', 'R$ 1.500,00', dataOk);
    expect(validarLinhaRecebida(linha).ok).toBe(true);
  });

  // Antes este caso afirmava o contrário ("vira 10 com o DDI e passa"): o 55
  // acrescentado era lido como DDD de Santa Maria/RS e a cobrança ia para um
  // número que ninguém informou. Sem DDD a linha é recusada, nos dois lados.
  it('telefone sem DDD (8 dígitos) é recusado na prévia e na gravação, com o mesmo veredito', () => {
    const linha = normalizarComoPrevia('Cliente', '33334444', '100', dataOk);
    expect(linha.telefone).toBe('5533334444');
    expect(validarLinhaRecebida(linha).ok).toBe(false);
    expect(validarTelefone('33334444').ok).toBe(false);
  });

  it('telefone longo demais é recusado — e a prévia recusa junto, sem descarte silencioso', () => {
    const linha = normalizarComoPrevia('Cliente', '1234567890123456', '100', dataOk);
    const resultado = validarLinhaRecebida(linha);
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.motivo).toMatch(/telefone/i);
  });
});

// ---------------------------------------------------------------------------
// Gravação em lote
//
// Estas funções substituíram um loop que fazia 3 idas ao banco por linha. O
// loop acertava a deduplicação por ACIDENTE DE ORDEM: a segunda linha idêntica
// consultava o banco depois de a primeira já ter sido inserida, e a encontrava.
// Em lote não existe esse acidente — a regra virou explícita, e é isto que os
// testes abaixo protegem. Se algum deles cair, o sintoma em produção é título
// financeiro duplicado.
// ---------------------------------------------------------------------------

function linha(
  n: number,
  telefone: string,
  valor: number,
  dataVencimento = '2026-03-10',
  nome = `Cliente ${n}`,
): LinhaImportacao {
  return { linha: n, nome, telefone, valor, dataVencimento };
}

describe('clientesParaUpsert', () => {
  it('deduplica por telefone — mandar o mesmo duas vezes derruba o upsert inteiro (SQLSTATE 21000)', () => {
    const clientes = clientesParaUpsert([
      linha(2, '5511900000001', 100),
      linha(3, '5511900000001', 200),
      linha(4, '5511900000002', 300),
    ]);
    expect(clientes).toHaveLength(2);
    expect(clientes.map((c) => c.telefone).sort()).toEqual(['5511900000001', '5511900000002']);
  });

  it('vence o último nome visto, como fazia o upsert linha a linha', () => {
    const clientes = clientesParaUpsert([
      linha(2, '5511900000001', 100, '2026-03-10', 'Nome Antigo'),
      linha(3, '5511900000001', 200, '2026-03-10', 'Nome Novo'),
    ]);
    expect(clientes).toEqual([{ telefone: '5511900000001', nome: 'Nome Novo' }]);
  });

  it('lista vazia não gera lote', () => {
    expect(clientesParaUpsert([])).toEqual([]);
  });
});

describe('planejarImportacao', () => {
  const mapa = new Map([
    ['5511900000001', 'cli-1'],
    ['5511900000002', 'cli-2'],
  ]);

  it('insere o que não existe', () => {
    const plano = planejarImportacao([linha(2, '5511900000001', 100)], mapa, []);
    expect(plano.aInserir).toHaveLength(1);
    expect(plano.aInserir[0]).toMatchObject({ linha: 2, cliente_id: 'cli-1', valor: 100 });
    expect(plano.duplicatas).toBe(0);
  });

  it('REGRESSÃO: duas linhas idênticas no mesmo arquivo geram 1 inserção e 1 duplicata', () => {
    const plano = planejarImportacao(
      [linha(2, '5511900000001', 100), linha(3, '5511900000001', 100)],
      mapa,
      [],
    );
    expect(plano.aInserir).toHaveLength(1);
    expect(plano.duplicatas).toBe(1);
  });

  it('REGRESSÃO: título que já existe no banco vira duplicata, não segunda cobrança', () => {
    const existentes: TituloExistente[] = [
      { id: 't', cliente_id: 'cli-1', valor: 100, data_vencimento: '2026-03-10', status: 'aberto' },
    ];
    const plano = planejarImportacao([linha(2, '5511900000001', 100)], mapa, existentes);
    expect(plano.aInserir).toHaveLength(0);
    expect(plano.duplicatas).toBe(1);
  });

  it('REGRESSÃO: reimportar o arquivo inteiro não insere nada de novo', () => {
    const arquivo = [
      linha(2, '5511900000001', 100),
      linha(3, '5511900000002', 250.5),
      linha(4, '5511900000001', 80, '2026-04-01'),
    ];
    const primeira = planejarImportacao(arquivo, mapa, []);
    expect(primeira.aInserir).toHaveLength(3);

    // O que a primeira importação gravou passa a existir no banco.
    const agoraNoBanco: TituloExistente[] = primeira.aInserir.map((t) => ({
      id: `t${t.linha}`,
      cliente_id: t.cliente_id,
      valor: t.valor,
      data_vencimento: t.data_vencimento,
      status: 'aberto',
    }));
    const segunda = planejarImportacao(arquivo, mapa, agoraNoBanco);
    expect(segunda.aInserir).toHaveLength(0);
    expect(segunda.duplicatas).toBe(3);
  });

  it('numeric do Postgres (2850) e valor do CSV (2850.00) são o MESMO título', () => {
    // O Postgres devolve `numeric` como número JSON: 2850.00 chega como 2850.
    // Sem normalizar os dois lados, a chave divergiria e o título entraria duas vezes.
    const existentes: TituloExistente[] = [
      { id: 't', cliente_id: 'cli-1', valor: 2850, data_vencimento: '2026-03-10', status: 'aberto' },
    ];
    const plano = planejarImportacao([linha(2, '5511900000001', 2850.0)], mapa, existentes);
    expect(plano.duplicatas).toBe(1);
    expect(plano.aInserir).toHaveLength(0);
  });

  it('mesmo cliente com valores diferentes gera dois títulos', () => {
    const plano = planejarImportacao(
      [linha(2, '5511900000001', 100), linha(3, '5511900000001', 200)],
      mapa,
      [],
    );
    expect(plano.aInserir).toHaveLength(2);
    expect(plano.duplicatas).toBe(0);
  });

  it('mesmo valor em clientes diferentes não é duplicata', () => {
    const plano = planejarImportacao(
      [linha(2, '5511900000001', 100), linha(3, '5511900000002', 100)],
      mapa,
      [],
    );
    expect(plano.aInserir).toHaveLength(2);
    expect(plano.duplicatas).toBe(0);
  });

  it('mesmo valor e cliente em vencimentos diferentes não é duplicata', () => {
    const plano = planejarImportacao(
      [linha(2, '5511900000001', 100, '2026-03-10'), linha(3, '5511900000001', 100, '2026-04-10')],
      mapa,
      [],
    );
    expect(plano.aInserir).toHaveLength(2);
  });

  it('título de OUTRO cliente não bloqueia a inserção', () => {
    const existentes: TituloExistente[] = [
      { id: 't', cliente_id: 'cli-2', valor: 100, data_vencimento: '2026-03-10', status: 'aberto' },
    ];
    const plano = planejarImportacao([linha(2, '5511900000001', 100)], mapa, existentes);
    expect(plano.aInserir).toHaveLength(1);
    expect(plano.duplicatas).toBe(0);
  });

  it('linha sem cliente correspondente é reportada, nunca descartada em silêncio', () => {
    const plano = planejarImportacao([linha(2, '5511999999999', 100)], mapa, []);
    expect(plano.aInserir).toHaveLength(0);
    expect(plano.duplicatas).toBe(0);
    expect(plano.semCliente.map((l) => l.linha)).toEqual([2]);
  });

  it('preserva o número da linha de origem para relatar erro', () => {
    const plano = planejarImportacao([linha(42, '5511900000001', 100)], mapa, []);
    expect(plano.aInserir[0].linha).toBe(42);
  });

  // Medido em 2026-12-31: a consulta só trazia títulos `aberto`, então a
  // reimportação criava uma segunda cobrança de quem tinha prometido pagar.
  const comStatus = (status: TituloExistente['status']): TituloExistente => ({
    id: 't',
    cliente_id: 'cli-1',
    valor: 100,
    data_vencimento: '2026-03-10',
    status,
  });

  it.each(['aberto', 'promessa', 'sem_resposta'] as const)(
    'REGRESSÃO: reimportar título em "%s" é duplicata, nem autorizando entra de novo',
    (status) => {
      const plano = planejarImportacao(
        [linha(2, '5511900000001', 100)], mapa, [comStatus(status)], new Set([2]),
      );
      expect(plano).toMatchObject({ aInserir: [], duplicatas: 1, jaPagas: [] });
    },
  );

  it('igual a um título pago não entra sozinho: fica à espera de decisão', () => {
    const plano = planejarImportacao([linha(2, '5511900000001', 100)], mapa, [comStatus('pago')]);
    expect(plano.aInserir).toHaveLength(0);
    expect(plano.duplicatas).toBe(0);
    expect(plano.jaPagas.map((l) => l.linha)).toEqual([2]);
  });

  it('igual a um título pago e autorizado entra como cobrança nova', () => {
    const plano = planejarImportacao(
      [linha(2, '5511900000001', 100)], mapa, [comStatus('pago')], new Set([2]),
    );
    expect(plano.aInserir.map((t) => t.linha)).toEqual([2]);
    expect(plano.jaPagas).toHaveLength(0);
  });

  it('pago e em aberto ao mesmo tempo: vence a cobrança em andamento', () => {
    const plano = planejarImportacao(
      [linha(2, '5511900000001', 100)], mapa, [comStatus('pago'), comStatus('promessa')], new Set([2]),
    );
    expect(plano).toMatchObject({ aInserir: [], duplicatas: 1, jaPagas: [] });
  });

  it('linha repetida no arquivo e igual a um pago: toda linha aparece em uma contagem só', () => {
    const arquivo = [linha(2, '5511900000001', 100), linha(3, '5511900000001', 100)];
    const semAutorizar = planejarImportacao(arquivo, mapa, [comStatus('pago')]);
    expect(semAutorizar).toMatchObject({ aInserir: [], duplicatas: 1 });
    expect(semAutorizar.jaPagas).toHaveLength(1);

    const autorizandoAsDuas = planejarImportacao(arquivo, mapa, [comStatus('pago')], new Set([2, 3]));
    expect(autorizandoAsDuas.aInserir).toHaveLength(1);
    expect(autorizandoAsDuas).toMatchObject({ duplicatas: 1, jaPagas: [] });
  });

  it('nada a fazer com lista vazia', () => {
    const plano = planejarImportacao([], mapa, []);
    expect(plano).toEqual({ aInserir: [], duplicatas: 0, aCompletar: [], comOutraNota: [], jaPagas: [], semCliente: [] });
  });
});

describe('emLotes', () => {
  it('divide em lotes do tamanho pedido e mantém a ordem', () => {
    expect(emLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('lista menor que o lote vira um lote só', () => {
    expect(emLotes([1, 2], 500)).toEqual([[1, 2]]);
  });

  it('lista vazia não gera lote nenhum', () => {
    expect(emLotes([], 100)).toEqual([]);
  });
});

describe('removerJaExistentes', () => {
  // Usada na reconciliação depois que o índice único recusa um lote porque
  // outra importação gravou parte dele. Precisa concordar com
  // planejarImportacao sobre o que é "o mesmo título" — se divergir, o retry
  // reenvia o que já existe e a importação não converge.
  const pendente = (cliente_id: string, valor: number, data_vencimento = '2026-03-10') => ({
    linha: 2,
    cliente_id,
    valor,
    data_vencimento,
  });

  it('remove os que já existem e mantém os que faltam', () => {
    const restantes = removerJaExistentes(
      [pendente('cli-1', 100), pendente('cli-2', 200)],
      [{ id: 't', cliente_id: 'cli-1', valor: 100, data_vencimento: '2026-03-10', status: 'aberto' }],
    );
    expect(restantes).toHaveLength(1);
    expect(restantes[0].cliente_id).toBe('cli-2');
  });

  it('usa a MESMA normalização de valor que planejarImportacao', () => {
    // O Postgres devolve numeric 2850.00 como 2850; sem normalizar, o retry
    // reenviaria um título que o banco acabou de recusar — laço infinito.
    const restantes = removerJaExistentes(
      [pendente('cli-1', 2850.0)],
      [{ id: 't', cliente_id: 'cli-1', valor: 2850, data_vencimento: '2026-03-10', status: 'aberto' }],
    );
    expect(restantes).toHaveLength(0);
  });

  it('concorda com planejarImportacao sobre o que é duplicata', () => {
    const existentes: TituloExistente[] = [{ id: 't', cliente_id: 'cli-1', valor: 100, data_vencimento: '2026-03-10', status: 'aberto' }];
    const mapa = new Map([['5511900000001', 'cli-1']]);

    const plano = planejarImportacao(
      [{ linha: 2, nome: 'X', telefone: '5511900000001', valor: 100, dataVencimento: '2026-03-10' }],
      mapa,
      existentes,
    );
    const restantes = removerJaExistentes([pendente('cli-1', 100)], existentes);

    expect(plano.aInserir).toHaveLength(0);
    expect(restantes).toHaveLength(0);
  });

  it('título pago não conta como existente: o índice único também não o enxerga', () => {
    const existe = (status: TituloExistente['status']): TituloExistente[] => [
      { id: 't', cliente_id: 'cli-1', valor: 100, data_vencimento: '2026-03-10', status },
    ];
    expect(removerJaExistentes([pendente('cli-1', 100)], existe('pago'))).toHaveLength(1);
    expect(removerJaExistentes([pendente('cli-1', 100)], existe('promessa'))).toHaveLength(0);
  });

  it('sem nada existente, devolve a lista inteira', () => {
    const pendentes = [pendente('cli-1', 100), pendente('cli-2', 200)];
    expect(removerJaExistentes(pendentes, [])).toHaveLength(2);
  });

  it('vencimento diferente não é o mesmo título', () => {
    const restantes = removerJaExistentes(
      [pendente('cli-1', 100, '2026-04-10')],
      [{ id: 't', cliente_id: 'cli-1', valor: 100, data_vencimento: '2026-03-10', status: 'aberto' }],
    );
    expect(restantes).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Formato decidido pela coluna (PLANEJAMENTO.md §5.3, Fase 1)
// ---------------------------------------------------------------------------

describe('perfilarColunaValor', () => {
  it('prova BR por vírgula decimal ou ponto de milhar com vírgula', () => {
    expect(perfilarColunaValor(['1.500', '2.350,90'])).toEqual({ convencao: 'br', conflito: false });
    expect(perfilarColunaValor(['1.500', '320,5'])).toEqual({ convencao: 'br', conflito: false });
    expect(perfilarColunaValor(['1.500', '1.234.567'])).toEqual({ convencao: 'br', conflito: false });
    expect(perfilarColunaValor(['R$ 1.500', 'R$ 99,90'])).toEqual({ convencao: 'br', conflito: false });
  });

  it('prova US por ponto decimal ou vírgula de milhar com ponto', () => {
    expect(perfilarColunaValor(['1.500', '1500.50'])).toEqual({ convencao: 'us', conflito: false });
    expect(perfilarColunaValor(['1.500', '1,500.00'])).toEqual({ convencao: 'us', conflito: false });
  });

  it('célula ambígua ou sem separador não prova nada', () => {
    expect(perfilarColunaValor(['1.500', '2.850', '1500', ''])).toEqual({ convencao: null, conflito: false });
  });

  it('"1,500" não decide a coluna — já é lido por regra fixa', () => {
    expect(perfilarColunaValor(['1.500', '1,500'])).toEqual({ convencao: null, conflito: false });
  });

  it('provas nos dois sentidos são conflito, e conflito não escolhe lado', () => {
    expect(perfilarColunaValor(['1.500,00', '1500.50'])).toEqual({ convencao: null, conflito: true });
  });

  it('texto que não é número não vota', () => {
    expect(perfilarColunaValor(['1.500', 'abc,12', 'n/d'])).toEqual({ convencao: null, conflito: false });
  });
});

describe('normalizarValor com a convenção da coluna', () => {
  it('BR: "1.500" é mil e quinhentos', () => {
    expect(normalizarValor('1.500', 'br')).toBe(1500);
    expect(normalizarValor('R$ 2.850', 'br')).toBe(2850);
  });

  it('US: "1.500" continua recusado — R$ 1,50 com três casas não é dinheiro', () => {
    expect(normalizarValor('1.500', 'us')).toBeNaN();
    expect(motivoValorRecusado('1.500', { convencao: 'us', conflito: false })).toContain('ponto como decimal');
  });

  it('sem convenção, continua recusado', () => {
    expect(normalizarValor('1.500', null)).toBeNaN();
  });

  it('a convenção não muda o que já tinha leitura única', () => {
    for (const c of ['br', 'us', null] as const) {
      expect(normalizarValor('1.500,00', c)).toBe(1500);
      expect(normalizarValor('1,500.00', c)).toBe(1500);
      expect(normalizarValor('1.234.567', c)).toBe(1234567);
      expect(normalizarValor('1500.50', c)).toBe(1500.5);
      expect(normalizarValor('1500', c)).toBe(1500);
    }
  });

  it('coluna BR recusa "1,500" em vez de gravar mil vezes o valor', () => {
    expect(normalizarValor('1,500', 'br')).toBeNaN();
    expect(normalizarValor('1,500', 'us')).toBe(1500);
    expect(normalizarValor('1,500', null)).toBeNaN();
  });

  it('o motivo diz o que a coluna provou', () => {
    expect(motivoValorRecusado('1,500', { convencao: 'br', conflito: false })).toContain('vírgula como decimal');
    expect(motivoValorRecusado('1.500', { convencao: null, conflito: true })).toContain('mistura');
    expect(motivoValorRecusado('1.500', { convencao: null, conflito: false })).toContain('1.500,00');
  });
});

describe('perfilarColunaData', () => {
  it('prova dia primeiro quando um dia passa de 12', () => {
    expect(perfilarColunaData(['03/04/2026', '25/04/2026'])).toEqual({ ordem: 'dmy', provada: true });
  });

  it('prova mês primeiro quando o segundo número passa de 12', () => {
    expect(perfilarColunaData(['03/04/2026', '04/25/2026'])).toEqual({ ordem: 'mdy', provada: true });
  });

  it('sem prova, dia primeiro como sempre foi', () => {
    expect(perfilarColunaData(['03/04/2026', '2026-04-25', '20260425'])).toEqual({ ordem: 'dmy', provada: false });
  });

  it('provas nos dois sentidos deixam a ordem indefinida', () => {
    expect(perfilarColunaData(['25/04/2026', '04/25/2026'])).toEqual({ ordem: 'indefinida', provada: true });
  });

  it('separadores - e . contam como /', () => {
    expect(perfilarColunaData(['04-25-2026']).ordem).toBe('mdy');
    expect(perfilarColunaData(['25.04.2026']).ordem).toBe('dmy');
  });
});

describe('normalizarData com a ordem da coluna', () => {
  it('mdy lê mês primeiro', () => {
    expect(normalizarData('03/04/2026', 'mdy')).toBe('2026-03-04');
    expect(normalizarData('10/25/2026', 'mdy')).toBe('2026-10-25');
  });

  it('dmy (padrão) segue como antes', () => {
    expect(normalizarData('03/04/2026')).toBe('2026-04-03');
    expect(normalizarData('10/25/2026')).toBeNull();
  });

  it('indefinida recusa a célula ambígua e aceita a que tem leitura única', () => {
    expect(normalizarData('03/04/2026', 'indefinida')).toBeNull();
    expect(normalizarData('05/05/2026', 'indefinida')).toBe('2026-05-05');
    expect(normalizarData('25/04/2026', 'indefinida')).toBe('2026-04-25');
  });

  it('formatos com ano primeiro ignoram a ordem da coluna', () => {
    expect(normalizarData('2026-04-03', 'mdy')).toBe('2026-04-03');
    expect(normalizarData('2026/04/03', 'mdy')).toBe('2026-04-03');
    expect(normalizarData('20260403', 'mdy')).toBe('2026-04-03');
  });

  it('o motivo separa a data ambígua da data ilegível', () => {
    expect(motivoDataRecusada('03/04/2026', { ordem: 'indefinida', provada: true })).toContain('ambígua');
    expect(motivoDataRecusada('ontem', { ordem: 'dmy', provada: false })).toContain('Data inválida');
  });
});

describe('descreverLeitura', () => {
  it('diz a convenção quando provada, e o que acontece quando não', () => {
    const d = descreverLeitura({ convencao: 'br', conflito: false }, { ordem: 'dmy', provada: false });
    expect(d.valor).toContain('brasileiro');
    expect(d.data).toContain('padrão');
    expect(descreverLeitura({ convencao: null, conflito: false }, { ordem: 'mdy', provada: true }).valor).toContain('recusados');
  });
});

describe('provaDoPerfilDeValor / provaDoPerfilDeData', () => {
  it('aponta a primeira célula que provou a convenção decidida', () => {
    const celulas = ['1.500', '320,00', '2.350,90'];
    const perfil = perfilarColunaValor(celulas);
    expect(provaDoPerfilDeValor(celulas, perfil)).toEqual({ indice: 1, celula: '320,00' });
  });

  it('sem prova ou com conflito, não aponta nada', () => {
    expect(provaDoPerfilDeValor(['1.500', '200'], perfilarColunaValor(['1.500', '200']))).toBeNull();
    const misto = ['1.500,00', '1,500.00'];
    expect(provaDoPerfilDeValor(misto, perfilarColunaValor(misto))).toBeNull();
  });

  it('data: aponta a célula em que um lado não pode ser mês', () => {
    const br = ['03/04/2026', ' 25/11/2026 '];
    expect(provaDoPerfilDeData(br, perfilarColunaData(br))).toEqual({ indice: 1, celula: '25/11/2026' });
    const us = ['03/04/2026', '10/25/2026'];
    expect(provaDoPerfilDeData(us, perfilarColunaData(us))).toEqual({ indice: 1, celula: '10/25/2026' });
    const semProva = ['03/04/2026'];
    expect(provaDoPerfilDeData(semProva, perfilarColunaData(semProva))).toBeNull();
  });
});
