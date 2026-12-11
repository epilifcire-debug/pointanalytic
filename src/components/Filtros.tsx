import { X } from "lucide-react";
import { DIMENSOES, type useVendas } from "../lib/filtros";
import { OPERACOES } from "../lib/types";
import { hojeISO, somaDias } from "../lib/format";

type V = ReturnType<typeof useVendas>;
const nomeOp = (id: string) => OPERACOES.find((o) => o.id === id)?.nome ?? id;

export function FiltrosBar({ f, set, opcoes, so }: Pick<V, "f" | "set" | "opcoes"> & { so?: string[] }) {
  const hoje = hojeISO();
  const atalhos = [
    { label: "Ontem", ini: somaDias(hoje, -1), fim: somaDias(hoje, -1) },
    { label: "7 dias", ini: somaDias(hoje, -7), fim: hoje },
    { label: "30 dias", ini: somaDias(hoje, -30), fim: hoje },
  ];
  const dims = DIMENSOES.filter((d) => !so || so.includes(d.k));
  const ativos = dims.filter((d) => f[d.k]).length;
  return (
    <section className="filtros" aria-label="Filtros">
      <div className="f-periodo">
        <label className="f-campo"><span>De</span>
          <input type="date" value={f.ini} max={f.fim} onChange={(e) => e.target.value && set({ ini: e.target.value })} /></label>
        <label className="f-campo"><span>Até</span>
          <input type="date" value={f.fim} min={f.ini} onChange={(e) => e.target.value && set({ fim: e.target.value })} /></label>
        <div className="f-atalhos">
          {atalhos.map((a) => (
            <button key={a.label} type="button" className={`chip ${f.ini === a.ini && f.fim === a.fim ? "on" : ""}`}
              aria-pressed={f.ini === a.ini && f.fim === a.fim} onClick={() => set({ ini: a.ini, fim: a.fim })}>{a.label}</button>
          ))}
        </div>
      </div>
      <div className="f-dims">
        {dims.map((d) => (
          <label key={d.k} className={`f-campo ${f[d.k] ? "ativo" : ""}`}><span>{d.label}</span>
            <select value={f[d.k]} onChange={(e) => set({ [d.k]: e.target.value })}>
              <option value="">Todos</option>
              {opcoes[d.k].map((o) => <option key={o} value={o}>{d.k === "op" ? nomeOp(o) : o}</option>)}
            </select>
          </label>
        ))}
        {ativos > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => set(Object.fromEntries(dims.map((d) => [d.k, ""])))}>
            <X size={16} /> Limpar {ativos} filtro{ativos > 1 ? "s" : ""}
          </button>
        )}
      </div>
    </section>
  );
}
