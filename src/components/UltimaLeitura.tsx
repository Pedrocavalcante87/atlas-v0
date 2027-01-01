'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import Aviso from './ui/Aviso';
import { estiloBotao } from './ui/Botao';

// ---------------------------------------------------------------------------
// Uma releitura que falha não pode levar embora o que a pessoa está fazendo.
//
// Cada envio ou resultado registrado relê a carteira inteira. Com milhares de
// títulos são várias leituras seguidas, e bastava uma passar do prazo para a
// tela de falha tomar o lugar da lista: a linha aberta fechava e a data que
// estava sendo digitada se perdia (reproduzido com 9.500 títulos).
//
// Aqui a lista da última leitura boa continua na tela, com um aviso de que
// está desatualizada. Não é estado inventado: são os valores lidos na hora que
// "Atualizado às" mostra. Sem leitura boa anterior, `children` já é a tela de
// falha e aparece como sempre.
// ---------------------------------------------------------------------------

interface Props {
  /** Por que esta leitura falhou, ou null se deu certo. */
  falha: string | null;
  children: ReactNode;
}

export default function UltimaLeitura({ falha, children }: Props) {
  const [boa, setBoa] = useState<ReactNode>(null);
  if (falha === null && boa !== children) setBoa(children);

  const desatualizada = falha !== null && boa !== null;

  return (
    <>
      {desatualizada && (
        <Aviso
          tom="risco"
          titulo="A lista não foi atualizada"
          className="sticky top-4 max-lg:top-19 z-20 mb-4 shadow-elevada"
          acao={
            <Link href="/" className={estiloBotao('secundario', 'sm')}>
              Tentar de novo
            </Link>
          }
        >
          {falha} Os valores abaixo são da última leitura, no horário indicado ao lado de Atualizar.
        </Aviso>
      )}
      {desatualizada ? boa : children}
    </>
  );
}
