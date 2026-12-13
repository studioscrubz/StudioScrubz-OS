import { parseLjWorkOrders } from "./ljWorkOrder";

export async function readLjWorkOrderJpeg(file: File) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(file);
    return parseLjWorkOrders([data.text]);
  } finally {
    await worker.terminate();
  }
}
