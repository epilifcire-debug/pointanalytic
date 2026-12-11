// Extrai o texto interno do PDF linha a linha (sem OCR). Carregado só na tela Importar.
import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = worker;

export async function textoDoPdf(dados: ArrayBuffer): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(dados) }).promise;
  const linhas: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { items } = await page.getTextContent();
    // agrupa os pedaços de texto pela altura (y) e ordena da esquerda para a direita
    const porY = new Map<number, { x: number; s: string }[]>();
    for (const it of items) {
      if (!("str" in it) || !it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 3) * 3;
      const lista = porY.get(y) ?? [];
      lista.push({ x: it.transform[4], s: it.str.trim() });
      porY.set(y, lista);
    }
    [...porY.entries()].sort((a, b) => b[0] - a[0])
      .forEach(([, xs]) => linhas.push(xs.sort((a, b) => a.x - b.x).map((x) => x.s).join(" ")));
  }
  return linhas.join("\n");
}

export async function sha256(dados: ArrayBuffer) {
  const h = await crypto.subtle.digest("SHA-256", dados);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
