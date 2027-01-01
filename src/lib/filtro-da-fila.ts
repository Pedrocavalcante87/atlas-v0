// ---------------------------------------------------------------------------
// Os recortes da lista do dia. Filtro só esconde: não muda ordem, prioridade
// nem mensagem.
//
// O cliente aparece num recorte se tem ALGUM título nele. Assim quem clica em
// "Vencem hoje: R$ 2.555,00" sempre encontra de quem é esse dinheiro, mesmo
// que o cliente também tenha um título mais atrasado. Até 2027-01-01 contava
// só o título mais atrasado, e um indicador com valor podia abrir uma lista
// vazia. Por isso as contagens dos recortes podem somar mais que "Todos".
// ---------------------------------------------------------------------------

import { categorizarTitulo } from './prioridade';

export type FiltroDaFila = 'todos' | 'vencidos' | 'atraso-longo' | 'atraso-leve' | 'hoje' | 'a-vencer';

const ACEITA: Record<FiltroDaFila, (diasAtraso: number) => boolean> = {
  todos: () => true,
  vencidos: (d) => d > 0,
  'atraso-longo': (d) => categorizarTitulo(d) === 'atraso_longo',
  'atraso-leve': (d) => categorizarTitulo(d) === 'atraso_leve',
  hoje: (d) => d === 0,
  'a-vencer': (d) => d < 0,
};

export function passaNoFiltro(filtro: FiltroDaFila, titulos: { diasAtraso: number }[]): boolean {
  return titulos.some((t) => ACEITA[filtro](t.diasAtraso));
}
