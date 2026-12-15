'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SimboloAtlas } from '@/components/Marca';
import { Botao } from '@/components/ui/Botao';
import {
  IconeAlerta,
  IconeCadeado,
  IconeEmail,
  IconeInfo,
  IconeOlho,
  IconeOlhoFechado,
  IconeSeta,
  IconeVerificar,
} from '@/components/ui/Icone';
import { chamarApi, mensagemDeFalha } from '@/lib/resposta-http';

// ---------------------------------------------------------------------------
// Tela de entrada.
//
// É a única tela do produto que segue regras visuais próprias (raio de 16px,
// sombra no cartão, título de 32px): está sozinha, sem dado nenhum ao lado, e
// é a primeira impressão de quem vai confiar números de cobrança ao Atlas.
// Depois do login vale o sistema de sempre — ver globals.css.
// ---------------------------------------------------------------------------

const INDICADORES = ['Seguro', 'Escalável', 'Confiável'];

// Campo comum aos dois inputs. O ícone à esquerda acompanha o foco pelo
// `group-focus-within` do invólucro; a borda e o anel acompanham pelo próprio
// input. Erro troca os dois para `risco`, e o foco continua visível.
function classesCampo(comErro: boolean) {
  return (
    'w-full h-12 rounded-lg border bg-superficie pl-11 text-base text-texto ' +
    'placeholder:text-texto-fraco/70 outline-none transition-[border-color,box-shadow] duration-200 ' +
    (comErro
      ? 'border-risco-500 focus:ring-4 focus:ring-risco-100'
      : 'border-borda hover:border-borda-forte focus:border-marca-600 focus:ring-4 focus:ring-marca-100')
  );
}

const ICONE_CAMPO =
  'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-texto-fraco ' +
  'transition-colors duration-200 group-focus-within:text-marca-600';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sucesso, setSucesso] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [ajudaSenha, setAjudaSenha] = useState(false);
  const cartao = useRef<HTMLDivElement>(null);
  const router = useRouter();

  function sinalizarRecusa() {
    const el = cartao.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Web Animations em vez de classe: a mesma recusa duas vezes seguidas
    // precisa tremer de novo, e uma classe que já está aplicada não reinicia.
    el.animate(
      [
        { transform: 'none' },
        { transform: 'translateX(-4px)' },
        { transform: 'translateX(4px)' },
        { transform: 'none' },
      ],
      { duration: 220, easing: 'ease-in-out' },
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    // `chamarApi` não rejeita: sem ele, uma queda de rede deixava o botão em
    // "Entrando…" para sempre, sem mensagem nenhuma.
    const leitura = await chamarApi('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (leitura.tipo === 'ok') {
      // O botão fica travado em "Acesso liberado" até a navegação terminar:
      // voltar a "Entrar" daria a impressão de que nada aconteceu.
      setSucesso(true);
      router.push('/');
      router.refresh();
      return;
    }

    const status = 'status' in leitura ? leitura.status : 0;
    // 429 é o limitador de tentativas, não credencial errada — dizer
    // "incorretos" a quem já acertou mandaria a pessoa tentar de novo em vez
    // de esperar, que é o oposto do que precisa acontecer.
    setError(
      status === 429
        ? 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'
        : status === 401
        ? 'E-mail ou senha incorretos.'
        : mensagemDeFalha(leitura, 'Não foi possível entrar agora. Tente de novo.'),
    );
    setLoading(false);
    sinalizarRecusa();
  }

  const comErro = Boolean(error);
  const descricao = [error ? 'erro-login' : '', ajudaSenha ? 'ajuda-senha' : '']
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-superficie-sutil">
      {/* --- Lado institucional ------------------------------------------- */}
      <aside
        className="relative overflow-hidden lg:w-2/5 bg-linear-to-br from-marca-800 via-marca-900 to-marca-950
                   text-white px-6 py-8 sm:px-10 lg:px-14 lg:py-12 flex flex-col"
      >
        {/* Luz e malha: dão profundidade ao gradiente sem virar ilustração. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0
                     bg-[radial-gradient(circle_at_15%_0%,var(--color-marca-500)_0%,transparent_55%)] opacity-35"
        />
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full text-white/4">
          <defs>
            <pattern id="malha-login" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="currentColor" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#malha-login)" />
        </svg>

        <div className="relative flex items-center gap-3 motion-safe:animate-surgir">
          <span className="grid place-items-center w-10 h-10 rounded-full bg-white/8 ring-1 ring-white/15">
            <SimboloAtlas className="w-5 h-5" />
          </span>
          <span className="font-semibold text-titulo tracking-[-0.025em]">Atlas</span>
        </div>

        <div className="relative mt-8 lg:mt-auto lg:mb-auto max-w-sm motion-safe:animate-surgir [animation-delay:60ms]">
          <p className="text-titulo sm:text-abertura font-semibold text-balance">
            Gestão inteligente para empresas modernas.
          </p>
          <ul className="mt-6 lg:mt-10 flex flex-wrap gap-x-6 gap-y-3 lg:flex-col">
            {INDICADORES.map((rotulo) => (
              <li key={rotulo} className="flex items-center gap-2.5 text-base text-marca-100">
                <span className="grid place-items-center w-5 h-5 rounded-full bg-white/10 ring-1 ring-white/20">
                  <IconeVerificar className="w-3 h-3 text-white" />
                </span>
                {rotulo}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative hidden lg:block text-legenda text-marca-200/80">
          © {new Date().getFullYear()} Atlas
        </p>
      </aside>

      {/* --- Formulário ---------------------------------------------------- */}
      <main className="flex-1 lg:w-3/5 flex items-center justify-center px-4 py-10 sm:px-8 lg:py-16">
        <div
          ref={cartao}
          className="w-full max-w-110 bg-superficie border border-borda rounded-cartao shadow-cartao
                     p-6 sm:p-10 motion-safe:animate-surgir [animation-delay:120ms]"
        >
          <span className="hidden lg:grid place-items-center w-12 h-12 rounded-full bg-marca-50 ring-1 ring-marca-100 text-marca-700">
            <SimboloAtlas className="w-6 h-6" />
          </span>

          <h1 className="lg:mt-6 text-abertura font-semibold text-texto">Entrar no painel</h1>
          <p className="mt-2 text-subtitulo text-texto-suave">
            Use as credenciais de acesso da sua empresa.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="email" className="block text-corpo font-medium text-texto mb-2">
                E-mail
              </label>
              <div className="relative group">
                <input
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@suaempresa.com.br"
                  aria-invalid={comErro || undefined}
                  aria-describedby={error ? 'erro-login' : undefined}
                  data-foco-proprio
                  className={`${classesCampo(comErro)} pr-4`}
                  autoFocus
                />
                <IconeEmail className={ICONE_CAMPO} />
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-2">
                <label htmlFor="senha" className="block text-corpo font-medium text-texto">
                  Senha
                </label>
                <button
                  type="button"
                  onClick={() => setAjudaSenha((v) => !v)}
                  aria-expanded={ajudaSenha}
                  aria-controls="ajuda-senha"
                  className="text-corpo font-medium text-marca-700 rounded-xs underline-offset-4
                             transition-colors duration-150 hover:text-marca-900 hover:underline cursor-pointer"
                >
                  Esqueceu sua senha?
                </button>
              </div>
              <div className="relative group">
                <input
                  id="senha"
                  name="senha"
                  type={mostrarSenha ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  aria-invalid={comErro || undefined}
                  aria-describedby={descricao}
                  data-foco-proprio
                  className={`${classesCampo(comErro)} pr-12`}
                />
                <IconeCadeado className={ICONE_CAMPO} />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((v) => !v)}
                  aria-label={mostrarSenha ? 'Esconder senha' : 'Mostrar senha'}
                  aria-pressed={mostrarSenha}
                  aria-controls="senha"
                  className="absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center w-8 h-8 rounded-md
                             text-texto-fraco transition-colors duration-150
                             hover:text-texto hover:bg-superficie-afundada cursor-pointer"
                >
                  {mostrarSenha ? <IconeOlhoFechado className="w-4 h-4" /> : <IconeOlho className="w-4 h-4" />}
                </button>
              </div>

              {/* Não há recuperação de senha: o acesso é uma credencial única,
                  definida nas variáveis de ambiente da instalação. O link
                  explica isso em vez de levar a um fluxo que não existe. */}
              {ajudaSenha && (
                <div
                  id="ajuda-senha"
                  className="mt-3 flex gap-2.5 rounded-lg border border-borda bg-superficie-sutil p-3
                             text-corpo text-texto-suave motion-safe:animate-entrar"
                >
                  <IconeInfo className="w-4 h-4 mt-0.5 shrink-0 text-texto-fraco" />
                  <p>
                    O acesso ao Atlas é único e definido por quem administra esta instalação. Para
                    recuperar ou trocar a senha, fale com essa pessoa.
                  </p>
                </div>
              )}
            </div>

            {error && (
              <div
                id="erro-login"
                role="alert"
                className="flex gap-2.5 rounded-lg border border-risco-200 bg-risco-50 p-3
                           text-corpo text-risco-700 motion-safe:animate-entrar"
              >
                <IconeAlerta className="w-4 h-4 mt-0.5 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            <Botao
              type="submit"
              variante="primario"
              tamanho="xl"
              largura
              carregando={loading && !sucesso}
              disabled={sucesso}
              className="group mt-1 data-[sucesso]:disabled:opacity-100"
              data-sucesso={sucesso || undefined}
            >
              {sucesso ? (
                <>
                  <IconeVerificar className="w-4 h-4" />
                  Acesso liberado
                </>
              ) : loading ? (
                'Entrando…'
              ) : (
                <>
                  Entrar
                  <IconeSeta className="w-4 h-4 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5" />
                </>
              )}
            </Botao>
          </form>
        </div>
      </main>
    </div>
  );
}
