export function pdfViewport(page) {
  const { width, height } = page.getViewport({ scale: 1 });
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) throw new Error('Dimensioni PDF non valide.');
  // Bound memory use on mobile, including large engineering drawings.
  const scale = Math.min(4096 / Math.max(width, height), Math.sqrt(12000000 / (width * height)));
  return page.getViewport({ scale });
}

export async function renderPdfLayer(file) {
  const pdfjs = await import('/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    isEvalSupported: false
  });
  const canvas = document.createElement('canvas');
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const viewport = pdfViewport(page);
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    if (!blob) throw new Error('Conversione PDF fallita.');
    return blob;
  } catch (error) {
    throw new Error(error.name === 'PasswordException' ? 'Il PDF è protetto da password.' : 'PDF non valido o non leggibile.', { cause: error });
  } finally {
    canvas.width = canvas.height = 0;
    await task.destroy();
  }
}
