import { PDFDocument } from "pdf-lib";

export interface PdfChunkItem {
  file: File;
  startPage: number;
  endPage: number;
  totalPages: number;
}

const DEFAULT_MAX_BYTES_PER_CHUNK = 3_400_000; // أقل من حد Vercel (4.5 MB) بهامش أمان للـ FormData
const DEFAULT_MAX_PAGES_PER_CHUNK = 10;

/**
 * تقسيم ملف PDF الكبير (أو طويل الصفحات) في المتصفح إلى أجزاء صغيرة متتالية
 * حتى يمكن رفع كتاب أو ملزمة كاملة مهما كان حجمها دون تجاوز حدود الخادم.
 */
export async function splitPdfForUpload(
  file: File,
  options?: {
    maxBytesPerChunk?: number;
    maxPagesPerChunk?: number;
  }
): Promise<{ totalPages: number; chunks: PdfChunkItem[] }> {
  const maxBytes = options?.maxBytesPerChunk ?? DEFAULT_MAX_BYTES_PER_CHUNK;
  const maxPages = options?.maxPagesPerChunk ?? DEFAULT_MAX_PAGES_PER_CHUNK;

  const arrayBuffer = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();

  if (totalPages === 0) {
    throw new Error("ملف PDF لا يحتوي على أي صفحات.");
  }

  // إذا كان الملف صغيراً ومحدود الصفحات يُرسل مباشرة كجزء واحد
  if (file.size <= maxBytes && totalPages <= maxPages) {
    return {
      totalPages,
      chunks: [{ file, startPage: 1, endPage: totalPages, totalPages }],
    };
  }

  const baseName = file.name.replace(/\.pdf$/i, "") || "exam-source";
  const chunks: PdfChunkItem[] = [];
  let cursor = 0;

  while (cursor < totalPages) {
    let takePages = Math.min(maxPages, totalPages - cursor);
    let builtBytes: Uint8Array | null = null;

    while (takePages >= 1) {
      const subDoc = await PDFDocument.create();
      const pageIndices = Array.from({ length: takePages }, (_, idx) => cursor + idx);
      const copiedPages = await subDoc.copyPages(srcDoc, pageIndices);
      for (const page of copiedPages) {
        subDoc.addPage(page);
      }
      const bytes = await subDoc.save();
      if (bytes.byteLength <= maxBytes || takePages === 1) {
        if (bytes.byteLength > 4_100_000) {
          throw new Error(
            `الصفحة رقم ${cursor + 1} حجمها كبير جداً بمفردها (${(
              bytes.byteLength /
              (1024 * 1024)
            ).toFixed(1)} ميجابايت). يرجى تقليل دقة الصور في تلك الصفحة.`
          );
        }
        builtBytes = bytes;
        break;
      }
      takePages = Math.max(1, Math.floor(takePages / 2));
    }

    if (!builtBytes) {
      throw new Error("تعذر تقسيم ملف PDF.");
    }

    const startPage = cursor + 1;
    const endPage = cursor + takePages;
    const chunkBlob = new Blob([new Uint8Array(builtBytes)], { type: "application/pdf" });
    const chunkFile = new File([chunkBlob], `${baseName}-p${startPage}-${endPage}.pdf`, {
      type: "application/pdf",
    });

    chunks.push({
      file: chunkFile,
      startPage,
      endPage,
      totalPages,
    });

    cursor += takePages;
  }

  return { totalPages, chunks };
}
