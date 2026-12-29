import { useEffect, useRef, useState, type CSSProperties } from "react";

// Onde cada caixa termina para formar o visto (px a partir do centro dela). Modelo: efcsys-skills/skills/recuperar-senha.
const VISTO = [[-34, 2], [-22, 13], [-10, 24], [6, 9], [22, -6], [38, -22]];
export type EstadoOtp = "digitando" | "conferindo" | "erro" | "ok";

/** Código de 6 números. Um input de verdade fica por cima das caixas: colar, teclado numérico e preenchimento automático funcionam. */
export function CodigoOtp({ valor, onChange, estado = "digitando", onFimOk }: {
  valor: string; onChange: (v: string) => void; estado?: EstadoOtp; onFimOk?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [entrando, setEntrando] = useState(true); // pontos viram caixas só na primeira vez
  useEffect(() => {
    input.current?.focus();
    const t = setTimeout(() => setEntrando(false), 800);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (estado !== "ok") return;
    const t = setTimeout(() => onFimOk?.(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1650);
    return () => clearTimeout(t);
  }, [estado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (estado === "erro") input.current?.focus(); }, [estado]);

  const largura = innerWidth <= 360 ? 46 : 52; // caixa + espaço, igual ao CSS
  return (
    <div className={`otp${entrando && estado === "digitando" ? " otp--entrada" : ""} otp--${estado}`} onClick={() => input.current?.focus()}>
      <input ref={input} className="otp-input" value={valor} aria-label="Código de 6 números"
        inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={estado === "conferindo" || estado === "ok"}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      {VISTO.map(([x, y], i) => (
        <div key={i} aria-hidden="true" className={`otp-caixa${estado === "digitando" && i === Math.min(valor.length, 5) ? " ativa" : ""}`}
          style={{ "--i": i, "--dx": `${x - (i - 2.5) * largura}px`, "--dy": `${y}px` } as CSSProperties}>
          {valor[i] ? <span key={valor[i] + i} className="otp-digito">{valor[i]}</span> : null}
        </div>
      ))}
      <svg className="otp-visto" viewBox="0 0 92 64" aria-hidden="true"><path d="M12 34 L36 56 L84 10" /></svg>
    </div>
  );
}
