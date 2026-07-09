import { execFile } from "child_process";
import { stat } from "fs/promises";
import path from "path";
import { promisify } from "util";
import { pythonCandidates } from "@/features/omr/lib/omrPythonClient";

const execFileAsync = promisify(execFile);

export type ExtractedOmrPdfPage = {
  diskPath: string;
  fileType: "image/png";
  fileSize: number;
  pageNumber: number;
  pageCount: number;
};

type RawExtractedPage = {
  path?: unknown;
  fileType?: unknown;
  fileSize?: unknown;
  pageNumber?: unknown;
  pageCount?: unknown;
};

type RawExtractedPdf = {
  pages?: unknown;
};

export async function extractOmrPdfPages(sourcePath: string, uploadDir: string, baseName: string): Promise<ExtractedOmrPdfPage[]> {
  let lastError: unknown = null;
  const script = path.join(process.cwd(), "omr_service", "extract_pdf_pages.py");

  for (const python of pythonCandidates()) {
    try {
      const { stdout } = await execFileAsync(
        python.command,
        [...python.args, script, "--file", sourcePath, "--output-dir", uploadDir, "--base-name", baseName],
        {
          encoding: "utf8",
          maxBuffer: 50 * 1024 * 1024,
          windowsHide: true,
          env: { ...process.env, PYTHONUTF8: "1" },
        }
      );
      return normalizeExtractedPages(stdout, uploadDir);
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(`PDF page extraction failed: ${lastError instanceof Error ? lastError.message : "unknown error"}`);
}

async function normalizeExtractedPages(stdout: string, uploadDir: string) {
  const raw = JSON.parse(stdout) as RawExtractedPdf;
  const rawPages = Array.isArray(raw.pages) ? raw.pages : [];
  const uploadRoot = path.resolve(uploadDir);
  const pages: ExtractedOmrPdfPage[] = [];

  for (const rawPage of rawPages) {
    const page = rawPage as RawExtractedPage;
    if (typeof page.path !== "string") continue;

    const diskPath = path.resolve(page.path);
    if (diskPath !== uploadRoot && !diskPath.startsWith(uploadRoot + path.sep)) continue;

    const file = await stat(diskPath);
    if (!file.isFile()) continue;

    const pageNumber = numberValue(page.pageNumber);
    const pageCount = numberValue(page.pageCount);
    if (!pageNumber || !pageCount) continue;

    pages.push({
      diskPath,
      fileType: "image/png",
      fileSize: file.size,
      pageNumber,
      pageCount,
    });
  }

  return pages;
}

function numberValue(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : null;
}
