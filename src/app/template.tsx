// ---------------------------------------------------------------------------
// Entrada suave de cada tela: o Next remonta o `template` a cada navegação, e
// só a ele (a barra lateral fica no layout e não pisca).
//
// Só CSS, sem componente de cliente. A animação não deixa `transform` no fim:
// um `transform` parado aqui mudaria a referência de tudo que é `fixed`.
// ---------------------------------------------------------------------------

export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="pagina-entra">{children}</div>;
}
