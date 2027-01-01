// ---------------------------------------------------------------------------
// Barra horizontal de proporção. Enfeite para quem enxerga: o valor vem sempre
// escrito ao lado, e por isso ela é `aria-hidden`.
// ---------------------------------------------------------------------------

export default function Barra({ parte, cor, atraso = 0 }: { parte: number; cor: string; atraso?: number }) {
  const p = Math.min(1, Math.max(0, parte));
  return (
    <div aria-hidden className="h-2 rounded-full overflow-hidden bg-superficie-afundada">
      <span
        className={`barra block h-full rounded-full ${cor}`}
        style={{ transform: `translateX(${(p - 1) * 100}%)`, animationDelay: `${atraso}ms` }}
      />
    </div>
  );
}
