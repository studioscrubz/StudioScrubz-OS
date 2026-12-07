import { parseLjWorkOrders } from "./ljWorkOrder";

export async function readLjWorkOrderPdf(file: File) {
  if (file.size > 15 * 1024 * 1024) throw new Error("Choose a PDF smaller than 15 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-") throw new Error("Choose a valid PDF work order.");

  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
  GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = getDocument({ data, isEvalSupported: false, enableXfa: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw new Error("Choose a PDF with 50 pages or fewer.");
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let lastY: number | undefined;
      let line = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const y = item.transform[5];
        if (lastY !== undefined && Math.abs(lastY - y) > 2) {
          if (line.trim()) lines.push(line.trim());
          line = "";
        }
        if (item.str.trim()) line += `${line ? " " : ""}${item.str.trim()}`;
        lastY = y;
      }
      if (line.trim()) lines.push(line.trim());
      pages.push(lines.join("\n"));
      page.cleanup();
    }
    return parseLjWorkOrders(pages);
  } finally {
    await task.destroy();
  }
}
