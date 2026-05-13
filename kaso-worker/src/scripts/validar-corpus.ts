import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as process from 'node:process';
import { CedulaParser } from '../extract-pdf/cedula-parser';
import { extractOrderedPdfLines } from '../extract-pdf/pdf-text-rebuilder';

type CorpusCase = {
    id: string;
    archivo: string;
    cedula: {
        fechaEmision: string;
        tribunal: string;
        expediente: string;
        caratula: string;
    };
};

function normalizeDateToIso(value: string): string {
    const trimmed = `${value ?? ''}`.trim();
    if (!trimmed) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

    const m = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return trimmed;
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3];
    return `${yyyy}-${mm}-${dd}`;
}

function normalizeSpanishDateToIso(value: string): string {
    const raw = `${value ?? ''}`.toLowerCase().trim();
    if (!raw) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

    const numeric = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (numeric) {
        const dd = numeric[1].padStart(2, '0');
        const mm = numeric[2].padStart(2, '0');
        const yyyy = numeric[3];
        return `${yyyy}-${mm}-${dd}`;
    }

    const cleaned = raw.replace(/[^\p{L}\d\s]/gu, ' ').replace(/\s+/g, ' ').trim();

    const monthMap: Record<string, string> = {
        enero: '01',
        febrero: '02',
        marzo: '03',
        abril: '04',
        mayo: '05',
        junio: '06',
        julio: '07',
        agosto: '08',
        septiembre: '09',
        setiembre: '09',
        octubre: '10',
        noviembre: '11',
        diciembre: '12',
    };

    const match = cleaned.match(
        /\b(\d{1,2})\s*(?:de\s*)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s*(?:de\s*)?(\d{4})\b/i,
    );
    if (!match) return value.trim();

    const dd = match[1].padStart(2, '0');
    const mm = monthMap[match[2].toLowerCase()] ?? '';
    const yyyy = match[3];
    if (!mm) return value.trim();
    return `${yyyy}-${mm}-${dd}`;
}

function normalizeTribunal(value: string): string {
    let normalized = `${value ?? ''}`.replace(/\s+/g, ' ').trim();
    if (!normalized) return '';

    const lower = normalized.toLowerCase();
    const sitoIdx = lower.indexOf(' sito en ');
    if (sitoIdx >= 0) {
        normalized = normalized.slice(0, sitoIdx).trim();
    }

    normalized = normalized.replace(/\s*-\s*$/g, '').trim();
    return normalized.toUpperCase();
}

async function readJson<T>(filePath: string): Promise<T> {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
}

async function main() {
    const repoRoot = path.resolve(__dirname, '..', '..', '..');
    const corpusPath = process.env.KASO_CORPUS_PATH
        ? path.resolve(process.env.KASO_CORPUS_PATH)
        : path.resolve(repoRoot, 'kaso-api', 'corpus.json');

    const cedulasDir = process.env.KASO_CEDULAS_DIR
        ? path.resolve(process.env.KASO_CEDULAS_DIR)
        : path.resolve(repoRoot, 'cedulas');

    const corpus = await readJson<CorpusCase[]>(corpusPath);
    const parser = new CedulaParser();

    let ok = 0;
    let total = 0;
    const failures: Array<{ id: string; archivo: string; field: string; expected: string; got: string }> = [];

    for (const caso of corpus) {
        total += 1;
        const pdfPath = path.resolve(cedulasDir, caso.archivo);
        const pdfBuffer = await fs.readFile(pdfPath);
        const lines = await extractOrderedPdfLines(pdfBuffer);
        const parsed = parser.parse(lines);

        const checks: Array<{ field: string; expected: string; got: string }> = [
            { field: 'expediente', expected: caso.cedula.expediente, got: parsed.expediente },
            { field: 'caratula', expected: caso.cedula.caratula, got: parsed.caratula },
            { field: 'tribunal', expected: normalizeTribunal(caso.cedula.tribunal), got: normalizeTribunal(parsed.tribunal) },
            {
                field: 'fechaEmision',
                expected: normalizeSpanishDateToIso(caso.cedula.fechaEmision),
                got: normalizeSpanishDateToIso(parsed.fechaCedula),
            },
        ];

        const bad = checks.filter((c) => c.expected && c.got && c.expected !== c.got);
        if (bad.length === 0) {
            ok += 1;
            // eslint-disable-next-line no-console
            console.log(`[${caso.id}] OK`);
            continue;
        }

        for (const b of bad) {
            failures.push({ id: caso.id, archivo: caso.archivo, field: b.field, expected: b.expected, got: b.got });
        }
        // eslint-disable-next-line no-console
        console.log(`[${caso.id}] FAIL (${bad.map((b) => b.field).join(', ')})`);
    }

    // eslint-disable-next-line no-console
    console.log(`\nResumen: ${ok}/${total} OK`);

    if (failures.length > 0) {
        // eslint-disable-next-line no-console
        console.log('\nDiferencias:');
        for (const f of failures) {
            // eslint-disable-next-line no-console
            console.log(`- [${f.id}] ${f.archivo} ${f.field}: expected="${f.expected}" got="${f.got}"`);
        }
        process.exit(1);
    }
}

main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
});
