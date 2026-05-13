import type { TextItem } from 'pdfjs-dist/types/src/display/api';

type PositionedText = {
    text: string;
    x: number;
    y: number;
};

const LINE_Y_TOLERANCE = 2.5;
const MAX_PDF_PAGES = 4;

export async function extractOrderedPdfLines(fileBuffer: Buffer): Promise<string[]> {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(fileBuffer),
        useWorkerFetch: false,
        isEvalSupported: false,
        useSystemFonts: true,
    });
    const doc = await loadingTask.promise;
    const lines: string[] = [];

    const pagesToProcess = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let pageNumber = 1; pageNumber <= pagesToProcess; pageNumber++) {
        const page = await doc.getPage(pageNumber);
        const textContent = await page.getTextContent();
        const items = textContent.items as TextItem[];

        const positioned = items
            .map((item) => {
                const str = `${item.str ?? ''}`.replace(/\s+/g, ' ').trim();
                if (!str) {
                    return null;
                }

                return {
                    text: str,
                    x: item.transform?.[4] ?? 0,
                    y: item.transform?.[5] ?? 0,
                } satisfies PositionedText;
            })
            .filter((item): item is PositionedText => item !== null)
            .sort((a, b) => (Math.abs(b.y - a.y) > LINE_Y_TOLERANCE ? b.y - a.y : a.x - b.x));

        const pageLines: Array<{ y: number; parts: PositionedText[] }> = [];
        for (const item of positioned) {
            const currentLine = pageLines[pageLines.length - 1];
            if (!currentLine || Math.abs(currentLine.y - item.y) > LINE_Y_TOLERANCE) {
                pageLines.push({ y: item.y, parts: [item] });
            } else {
                currentLine.parts.push(item);
            }
        }

        for (const line of pageLines) {
            const text = line.parts
                .sort((a, b) => a.x - b.x)
                .map((part) => part.text)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (text) {
                lines.push(text);
            }
        }
    }

    return normalizeLines(lines);
}

function normalizeLines(lines: string[]): string[] {
    const compact = lines
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => line.length > 0)
        .filter((line) => !isRepeatedHeader(line));

    const merged: string[] = [];
    for (const line of compact) {
        const prev = merged[merged.length - 1];
        if (prev && /-$/.test(prev)) {
            merged[merged.length - 1] = `${prev.slice(0, -1)}${line}`;
            continue;
        }
        merged.push(line);
    }

    return merged;
}

function isRepeatedHeader(line: string): boolean {
    return (
        /^poder judicial de la naci[oó]n$/i.test(line) ||
        /^c[eé]dula de notificaci[oó]n$/i.test(line) ||
        /^generada a trav[eé]s sistema gesti[oó]n notificaciones electr[oó]nicas$/i.test(line)
    );
}
