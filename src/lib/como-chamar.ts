// ---------------------------------------------------------------------------
// Como a mensagem chama o cliente: pessoa pelo primeiro nome, empresa pelo
// nome inteiro. Com só a primeira palavra, "Marcenaria Bom Teste" recebia
// "Oi Marcenaria", que não é o nome de ninguém.
//
// Não há campo dizendo o que é pessoa e o que é empresa, então a lista abaixo é
// um palpite. O erro barato é o do nome inteiro ("Oi Ana Lima" continua certo);
// por isso, qualquer sinal de que não é um nome de pessoa usa o nome todo.
// ---------------------------------------------------------------------------

/** Tipo societário: em qualquer posição do nome, é empresa. */
const SOCIEDADE = /(?:^|\s)(?:ltda|me|mei|epp|eireli|cia|s\s?[/.]?\s?a|ss|slu)\.?(?=$|[\s.,)-])/;

/** Tratamento: sozinho viraria "Oi Sr.". */
const TRATAMENTO = new Set('sr sra srs srta dr dra dona seu prof profa pr pe eng exmo ilmo'.split(' '));

// Ramo de negócio, pela raiz da palavra: "distribui" cobre distribuidora e
// distribuição. Raiz que também começa sobrenome ou nome (mar, cas, ferr) fica de
// fora ou vai por extenso em PALAVRAS.
const RAIZES =
  'academi acougue adega advoca agencia agro alimentos armaze armarinho artefato assessori associa atacad atelie autoescola automoti autopec auto- ' +
  'barbearia bebidas bicicletari borrachari botequim boutique brinquedos buffet cabeleireir cafeteria calcados carpintaria ' +
  'carvoaria cartorio cervejaria chaveiro choperia churrascaria clinica colchoes comerci comercio condominio confec confeitaria ' +
  'conserto consorcio construt construc consultori conveniencia cooperativ corretora cosmetic cozinha decorac delicatessen ' +
  'deposito despachante destilaria distribui doceria drogari editora eletrica eletric eletro embalage empori ' +
  'empreendiment empresa empreiteira engenharia entregas equipament escritorio esquadria estamparia estetica estofa estudio exportadora ' +
  'fabrica farmacia fazenda ferragen ferragist ferramenta floricultura fotografi fornecedor franquia frigorific fundacao funilaria ' +
  'galeteria gesso grafica granit hamburgueri hidraulic horti hospita hotel igreja imobiliari importa import industri informatica ' +
  'instala instituto joalheria laborator lanchonete lanches lavanderia laticini livraria locadora logistic loteamento ' +
  'madeireira magazine manutenc maquinas marcenaria marmoraria material materiais mecanica mercadinho mercado mercearia metalurgic minimercado ' +
  'modas montadora motel moveis moto- motos movelaria oficina organizac otica padaria panificador papelaria pastelaria ' +
  'perfumaria petiscaria petshop piscina pizzaria planejados plastico pousada prefeitura prestadora produtos produtora quitanda ' +
  'quiosque reforma refeic refrigerac representac restaurante revend roupas salao serralheria servico siderurgic sindicato ' +
  'solucoes sorveteria supermercado supriment tabacaria tapecaria tecidos tecnologia telecom tintas tornearia transport turismo ' +
  'usina utilidades varejo veiculos veterinari vidracaria vidros vestuario';
const RAMO = new RegExp(`(?:^|\\s)(?:${RAIZES.trim().split(/\s+/).join('|')})`);

/** Curtas ou parecidas demais com nome de gente para valer como raiz. */
const PALAVRAS = new Set(
  ('acai art artes auto autos bar banca barraca bazar bistro box buteco cafe carnes carvao casa centro center chale clube ' +
    'colegio creche curso cursos decor delivery design doces escola espaco espetaria express festas fitness foto gas grill grupo ' +
    'haras loja lojas home house imoveis lava madeiras maison mini moda moto odonto pecas pet pizza point posto pub racoes rancho ' +
    'recanto rede salgados shop shopping sitio spa studio super sushi tech tele texteis toldos store sul norte brasil filhos irmaos').split(' '),
);

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function ehEmpresa(nome: string): boolean {
  const n = semAcento(nome).trim();
  // "&", número (CNPJ no nome do MEI, "Mercado 24h") e barra não aparecem em nome de pessoa.
  if (/[&\d/@]/.test(n)) return true;
  return SOCIEDADE.test(n) || RAMO.test(n) || n.split(/[^a-z]+/).some((p) => PALAVRAS.has(p));
}

export function comoChamar(nomeCompleto: string): string {
  const nome = nomeCompleto.trim().replace(/\s+/g, ' ');
  const primeira = nome.split(' ')[0];
  const soletras = semAcento(primeira).replace(/[^a-z]/g, '');
  // "A Barateira", "J. Silva", "Silva, Ana", "Sr. João": a primeira palavra não é um nome.
  const primeiraNaoServe = soletras.length < 2 || /[.,;:]$/.test(primeira) || TRATAMENTO.has(soletras) || soletras === 'os' || soletras === 'as';
  return primeiraNaoServe || ehEmpresa(nome) ? nome : primeira;
}
