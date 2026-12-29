// Transições de login EFCsys (cópia tipada de efcsys-skills/skills/efeitos-site/transicoes-login.js).
// Troca dentro do card e entrada no painel em tela cheia. Cores: --transicao (corpo) e --transicao-borda (filete).
export type TipoTransicao = "onda" | "cortina" | "persiana" | "iris" | "virar";
export const TIPOS: TipoTransicao[] = ["onda", "cortina", "persiana", "iris", "virar"];
type Origem = { x: number | string; y: number | string };
type Estado = { spread: number; oa: number[]; ob: number[]; origem: Origem };

const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export function rowOffsets(n = 32) {
  const a = Math.random() * Math.PI * 2;
  const raw = Array.from({ length: n }, (_, i) => Math.sin(a + i * 0.1));
  const lo = Math.min(...raw), hi = Math.max(...raw);
  return raw.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

function faixas(ta: number, tb: number, oa: number[], ob: number[], spread: number, step: boolean) {
  const n = oa.length, x = (p: number, off: number) => 106 - 112 * ease(clamp((p - off * spread) / (1 - spread)));
  const a = clamp(ta * 2), b = clamp(tb * 2 - 1), ida: string[] = [], volta: string[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = (step ? i / n : i / (n - 1)) * 102 - 1, y1 = step ? ((i + 1) / n) * 102 - 1 : y0;
    const xa = x(a, oa[i]).toFixed(2), xb = x(b, ob[i]).toFixed(2);
    ida.push(`${xa}% ${y0.toFixed(2)}%`, `${xa}% ${y1.toFixed(2)}%`);
    volta.unshift(`${xb}% ${y1.toFixed(2)}%`, `${xb}% ${y0.toFixed(2)}%`);
  }
  return `polygon(${ida.concat(volta).join(",")})`;
}

function cortina(ta: number, tb: number) {
  const L = (p: number) => 125 - 150 * ease(clamp(p));
  const a = L(ta * 2), b = L(tb * 2 - 1);
  return `polygon(${a}% -1%,${b}% -1%,${b + 25}% 101%,${a + 25}% 101%)`;
}

function iris(t: number, o: Origem) {
  if (t <= 0.5) return `circle(${(150 * ease(clamp(t * 2))).toFixed(2)}% at ${o.x}% ${o.y}%)`;
  return `circle(${(150 * (1 - ease(clamp(t * 2 - 1)))).toFixed(2)}% at 50% 50%)`;
}

function forma(tipo: TipoTransicao, t: number, d: number, est: Estado) {
  if (tipo === "cortina") return cortina(t + d, t - d);
  if (tipo === "iris") return iris(t + (d ? (t <= 0.5 ? 0.01 : -0.01) : 0), est.origem);
  if (tipo === "persiana") d = 0;
  return faixas(t + d, t - d, est.oa, est.ob, est.spread, tipo === "persiana");
}

function camada(raiz: HTMLElement, cls: string, cor: string, z: number) {
  const el = document.createElement("div");
  el.className = cls;
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:absolute;inset:0;z-index:${z};pointer-events:none;background:var(${cor});clip-path:polygon(110% 0,110% 0,110% 100%,110% 100%)`;
  raiz.appendChild(el);
  return el;
}

function origemDe(card: HTMLElement, origem?: MouseEvent | { clientX: number; clientY: number } | Origem): Origem {
  if (origem && "clientX" in origem) {
    const r = card.getBoundingClientRect();
    return { x: (((origem.clientX - r.left) / r.width) * 100).toFixed(1), y: (((origem.clientY - r.top) / r.height) * 100).toFixed(1) };
  }
  return (origem as Origem) || { x: 50, y: 50 };
}

function virar(card: HTMLElement, onMeio: () => unknown, duracao: number) {
  const meia = duracao / 2, opts: KeyframeAnimationOptions = { duration: meia, easing: "cubic-bezier(.55,0,.75,.2)", fill: "forwards" };
  return card.animate([{ transform: "perspective(1400px) rotateY(0)" }, { transform: "perspective(1400px) rotateY(90deg)" }], opts).finished
    .then(() => onMeio())
    .then(() => card.animate([{ transform: "perspective(1400px) rotateY(-90deg)" }, { transform: "perspective(1400px) rotateY(0)" }], { ...opts, easing: "cubic-bezier(.25,.8,.45,1)" }).finished)
    .then(() => { card.getAnimations().forEach((x) => x.cancel()); return true; });
}

type OpcoesTroca = { tipo?: TipoTransicao; onMeio?: () => unknown; duracao?: number; origem?: MouseEvent | { clientX: number; clientY: number } | Origem; spread?: number };

/** Troca o conteúdo do card com a transição. onMeio roda com o card coberto; se devolver Promise, espera coberta. */
export function transicaoTroca(card: HTMLElement, { tipo = "onda", onMeio = () => {}, duracao, origem, spread = 0.38 }: OpcoesTroca = {}): Promise<boolean> {
  if (card.dataset.transicao) return Promise.resolve(false);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve(onMeio()).then(() => true);
  if (!TIPOS.includes(tipo)) tipo = "onda";
  card.dataset.transicao = tipo;
  const fim = () => { delete card.dataset.transicao; return true; };
  if (tipo === "virar") return virar(card, onMeio, duracao || 900).finally(fim);

  const dur = duracao || (tipo === "persiana" ? 1200 : 1300);
  const n = tipo === "persiana" ? 7 : 32;
  const lin = Array.from({ length: n }, (_, i) => i / (n - 1));
  const est: Estado = {
    spread: tipo === "persiana" ? 0.5 : spread,
    oa: tipo === "persiana" ? lin : rowOffsets(n),
    ob: tipo === "persiana" ? lin : rowOffsets(n),
    origem: origemDe(card, origem),
  };
  const corpo = camada(card, "transicao-corpo", "--transicao", 50);
  const borda = camada(card, "transicao-borda", "--transicao-borda", 49);
  let t0 = performance.now(), trocou = false;
  return new Promise((resolve) => {
    (function quadro(agora: number) {
      const t = clamp((agora - t0) / dur);
      corpo.style.clipPath = forma(tipo, t, 0, est);
      borda.style.clipPath = forma(tipo, t, 0.007, est);
      if (!trocou && t >= 0.5) {
        trocou = true;
        const r = onMeio();
        if (r instanceof Promise) {
          const pausa = performance.now();
          r.finally(() => { t0 += performance.now() - pausa; requestAnimationFrame(quadro); });
          return;
        }
      }
      if (t < 1) { requestAnimationFrame(quadro); return; }
      corpo.remove(); borda.remove();
      resolve(fim());
    })(t0);
  });
}

/** A mesma transição na tela inteira: cobre tudo, roda onMeio (ex.: abrir o painel) e recua na tela nova. */
export function transicaoTela(tipo: TipoTransicao, onMeio: () => unknown, { cores = { corpo: "#000", borda: "#fff" }, origem }: { cores?: { corpo: string; borda: string }; origem?: OpcoesTroca["origem"] } = {}) {
  const tela = document.createElement("div");
  tela.style.cssText = `position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;--transicao:${cores.corpo};--transicao-borda:${cores.borda}`;
  document.body.appendChild(tela);
  return transicaoTroca(tela, { tipo: tipo === "virar" ? "iris" : tipo, onMeio, origem }).finally(() => tela.remove());
}

/** Abertura do app já logado: a camada #abertura do index.html recua com a segunda metade da transição, já no painel.
 *  anima=false (login, telas de erro) tira a camada na hora. Se o app abriu em menos de 300 ms, ela nem apareceu. */
export function abrirApp(tipo: TipoTransicao, { anima = true, duracao = 650 }: { anima?: boolean; duracao?: number } = {}): Promise<boolean> {
  const tela = document.getElementById("abertura");
  if (!tela || tela.dataset.saindo) return Promise.resolve(false);
  const apareceu = getComputedStyle(tela).visibility === "visible";
  if (!anima || !apareceu || matchMedia("(prefers-reduced-motion: reduce)").matches) { tela.remove(); return Promise.resolve(true); }
  tela.dataset.saindo = "1";
  tela.style.pointerEvents = "none"; // a pessoa já pode tocar no painel
  if (tipo === "virar") tipo = "iris";
  const n = tipo === "persiana" ? 7 : 32, lin = Array.from({ length: n }, (_, i) => i / (n - 1));
  const off = tipo === "persiana" ? lin : rowOffsets(n);
  const est: Estado = { spread: tipo === "persiana" ? 0.5 : 0.38, oa: off, ob: off, origem: { x: 50, y: 50 } };
  const corpo = tela.querySelector<HTMLElement>(".abertura-corpo")!;
  const borda = camada(tela, "transicao-borda", "--transicao-borda", 0);
  return new Promise((resolve) => {
    let t0: number | undefined;
    requestAnimationFrame(function quadro(agora) {
      t0 ??= agora;
      const t = 0.5 + clamp((agora - t0) / duracao) / 2;
      corpo.style.clipPath = forma(tipo, t, 0, est);
      borda.style.clipPath = forma(tipo, t, 0.007, est);
      if (t < 1) { requestAnimationFrame(quadro); return; }
      tela.remove();
      resolve(true);
    });
  });
}
