export type CedulaParsedData = {
    fechaCedula: string;
    destinatario: string;
    tribunal: string;
    expediente: string;
    caratula: string;
};

export type CedulaExtractedField = {
    key: string;
    label: string;
    value: string;
    confidence: number;
};

export class CedulaParserError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CedulaParserError';
    }
}

export class CedulaParser {
    parse(lines: string[]): CedulaParsedData {
        const text = lines.join('\n');

        const fechaCedula = this.extractFechaCedula(text);
        const destinatario = this.extractDestinatario(lines);
        const tribunal = this.extractTribunal(lines);
        const expediente = this.extractExpediente(text);
        const caratula = this.extractCaratula(text, lines);

        const missing: string[] = [];
        if (!expediente) missing.push('expediente');
        if (!caratula) missing.push('caratula');
        if (!fechaCedula) missing.push('fechaCedula');
        if (missing.length > 0) {
            throw new CedulaParserError(`Campos criticos faltantes: ${missing.join(', ')}`);
        }

        return {
            fechaCedula,
            destinatario,
            tribunal,
            expediente,
            caratula,
        };
    }

    toStructuredJson(data: CedulaParsedData): CedulaParsedData {
        return {
            fechaCedula: this.clean(data.fechaCedula),
            destinatario: this.clean(data.destinatario),
            tribunal: this.clean(data.tribunal),
            expediente: this.clean(data.expediente),
            caratula: this.clean(data.caratula),
        };
    }

    toExtractionFields(data: CedulaParsedData): CedulaExtractedField[] {
        const structured = this.toStructuredJson(data);
        return [
            {
                key: 'fecha_cedula',
                label: 'Fecha de emisión de la Cédula',
                value: structured.fechaCedula,
                confidence: 0.9,
            },
            { key: 'destinatario', label: 'Sr/a', value: structured.destinatario, confidence: 0.9 },
            { key: 'tribunal', label: 'Tribunal', value: structured.tribunal, confidence: 0.9 },
            { key: 'expediente', label: 'Expte Nro.', value: structured.expediente, confidence: 0.95 },
            { key: 'caratulado', label: 'Caratulado', value: structured.caratula, confidence: 0.95 },
        ].filter((field) => field.value);
    }

    private extractFechaCedula(text: string): string {
        const match =
            text.match(/fecha de emisi[oó]n de (?:la\s+)?c[eé]dula[:\s]*([^\n]+)/i) ??
            text.match(/fecha de emisi[oó]n de (?:la\s+)?notificaci[oó]n[:\s]*([^\n]+)/i);
        return this.clean(match?.[1] ?? '');
    }

    private extractDestinatario(lines: string[]): string {
        const srLineIdx = lines.findIndex((line) => /sr\/a:/i.test(line));
        if (srLineIdx >= 0) {
            const inline = lines[srLineIdx].match(/sr\/a:\s*(.*)$/i)?.[1] ?? '';
            if (inline.trim() && !this.isLabel(inline)) {
                return this.clean(inline);
            }
            for (let i = srLineIdx + 1; i < Math.min(lines.length, srLineIdx + 6); i++) {
                if (!this.isLabel(lines[i])) {
                    return this.clean(lines[i]);
                }
            }
        }

        const fallback = lines.find((line) => /\bc\/\b/i.test(line) && /[A-ZÁÉÍÓÚÑ]/.test(line));
        return this.clean(fallback ?? '');
    }

    private extractTribunal(lines: string[]): string {
        const tribunalLine = lines.find((line) => /^tribunal:/i.test(line));
        if (!tribunalLine) {
            return '';
        }
        return this.clean(tribunalLine.replace(/^tribunal:\s*/i, ''));
    }

    private extractExpediente(text: string): string {
        const labeled =
            text.match(/expte\.?\s*n(?:ro\.?|[°oº])?\s*[:\-]?\s*(\d+)\s*\/\s*(\d{4})/i) ??
            text.match(/expte\.?\s*n(?:ro\.?|[°oº])?\s*[:\-]?\s*[a-z]{2,10}\s*(\d+)\s*\/\s*(\d{4})/i);
        const labeledNormalized = this.normalizeExpedienteMatch(labeled);
        if (labeledNormalized) return labeledNormalized;

        const any = text.match(/\b(\d+)\s*\/\s*(\d{4})\b/);
        return this.normalizeExpedienteMatch(any) ?? '';
    }

    private normalizeExpedienteMatch(match: RegExpMatchArray | null): string | null {
        if (!match) return null;
        const left = this.clean(match[1] ?? '');
        const right = this.clean(match[2] ?? '');
        if (!left || !right) return null;
        if (!/^\d+$/.test(left) || !/^\d{4}$/.test(right)) return null;
        return `${left}/${right}`;
    }

    private extractCaratula(text: string, lines: string[]): string {
        const byBlock = text.match(
            /caratulado:\s*([\s\S]*?)(?=\s*queda\s+ud\.?\s+legalmente\s+notificado|\s*tipo de domicilio|\s*fdo:|$)/i,
        );
        if (byBlock?.[1]) {
            return this.normalizeCaratulaValue(byBlock[1]);
        }

        const byLine = lines.find((line) => /\bc\/\b/i.test(line) && /[A-ZÁÉÍÓÚÑ]/.test(line));
        return this.normalizeCaratulaValue(byLine ?? '');
    }

    private normalizeCaratulaValue(value: string): string {
        let normalized = this.clean(value).replace(/^\d{6,}(?=[A-ZÁÉÍÓÚÑ])/u, '').trim();

        const lower = normalized.toLowerCase();
        const markers = [
            ' en tramite ante este tribunal',
            ' en trámite ante este tribunal',
            ' queda ud. legalmente notificado',
            ' queda ud legalmente notificado',
            ' se ha dictado la siguiente resolución',
            ' se ha dictado la siguiente resolucion',
        ];
        const cutIndexes = markers.map((marker) => lower.indexOf(marker)).filter((idx) => idx >= 0);
        if (cutIndexes.length > 0) {
            const firstCut = Math.min(...cutIndexes);
            normalized = normalized.slice(0, firstCut).trim();
        }

        return normalized;
    }

    private clean(value: string): string {
        return `${value ?? ''}`.replace(/\s+/g, ' ').trim();
    }

    private isLabel(value: string): boolean {
        return /^(domicilio:?|tipo de domicilio|electr[oó]nico|car[aá]cter:?|observaciones|copias:?|sr\/a:?)$/i.test(
            this.clean(value).replace(/:$/, ''),
        );
    }
}
