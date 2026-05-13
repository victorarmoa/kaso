// @ts-nocheck
import { CaseStatus, EventType } from '@prisma/client';
import * as fs from 'fs/promises';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { CedulaParserError } from './cedula-parser';
import { ExtractPdfProcessor } from './extract-pdf.processor';

jest.mock('./pdf-text-rebuilder', () => ({
    extractOrderedPdfLines: jest.fn().mockResolvedValue(['linea 1', 'linea 2']),
}));

describe('ExtractPdfProcessor functional', () => {
    let processor: ExtractPdfProcessor;
    let prisma: any;
    let llmAnalyzer: any;
    let txCaseUpdate: jest.Mock;
    let txCaseEventCreate: jest.Mock;

    beforeEach(() => {
        txCaseUpdate = jest.fn().mockResolvedValue({});
        txCaseEventCreate = jest.fn().mockResolvedValue({});

        prisma = {
            case: {
                findUnique: jest.fn().mockResolvedValue({
                    id: 'case-1',
                    estado: CaseStatus.INGRESADO,
                }),
            },
            $transaction: jest.fn().mockImplementation(async (fn: any) =>
                fn({
                    case: { update: txCaseUpdate },
                    caseEvent: { create: txCaseEventCreate },
                }),
            ),
        };

        llmAnalyzer = {
            analyzePdf: jest.fn().mockResolvedValue({ analysis: null, rawText: '', error: 'LLM disabled' }),
        };

        processor = new ExtractPdfProcessor(prisma, llmAnalyzer);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should keep flow alive and move case to EN_REVISION when parser fails with critical fields missing', async () => {
        jest.spyOn(processor as any, 'readFileWithRetry').mockResolvedValue(Buffer.from('pdf'));
        jest.spyOn(fs, 'stat').mockResolvedValue({ size: 321 } as any);
        jest.spyOn((processor as any).parser, 'parse').mockImplementation(() => {
            throw new CedulaParserError('Campos criticos faltantes: expediente, caratula, fechaCedula');
        });

        await (processor as any).handleExtractPdf({
            name: 'extract_pdf_job',
            data: {
                caseId: 'case-1',
                sourceFileKey: 'file.pdf',
                originalName: 'file.pdf',
            },
        });

        expect(txCaseUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'case-1' },
                data: expect.objectContaining({
                    estado: CaseStatus.EN_REVISION,
                    extractedSchemaVersion: 'v4',
                    extractedData: expect.objectContaining({
                        extractionError: 'Campos criticos faltantes: expediente, caratula, fechaCedula',
                        note: 'Extraccion incompleta: requiere validacion manual',
                    }),
                }),
            }),
        );
    });

    it('should update case expediente to ka-<expediente> when parser succeeds', async () => {
        jest.spyOn(processor as any, 'readFileWithRetry').mockResolvedValue(Buffer.from('pdf'));
        jest.spyOn(fs, 'stat').mockResolvedValue({ size: 321 } as any);
        jest.spyOn((processor as any).parser, 'parse').mockReturnValue({
            fechaCedula: '2026-02-10',
            destinatario: 'TEST',
            tribunal: 'TRIBUNAL: TEST',
            expediente: '30/2016',
            caratula: 'CARATULA',
        });
        jest.spyOn((processor as any).parser, 'toStructuredJson').mockImplementation((x: any) => x);
        jest.spyOn((processor as any).parser, 'toExtractionFields').mockReturnValue([]);

        await (processor as any).handleExtractPdf({
            name: 'extract_pdf_job',
            data: {
                caseId: 'case-1',
                sourceFileKey: 'file.pdf',
                originalName: 'file.pdf',
            },
        });

        expect(txCaseUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'case-1' },
                data: expect.objectContaining({
                    expediente: 'ka-30/2016',
                }),
            }),
        );
    });

    it('should persist controlled extraction error when source file is missing', async () => {
        jest.spyOn(processor as any, 'readFileWithRetry').mockRejectedValue(
            new Error("Source file not found for case case-1: /data/pdfs/missing.pdf (ENOENT)"),
        );

        await (processor as any).handleExtractPdf({
            name: 'extract_pdf_job',
            data: {
                caseId: 'case-1',
                sourceFileKey: 'missing.pdf',
                originalName: 'missing.pdf',
            },
        });

        expect(txCaseUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'case-1' },
                data: expect.objectContaining({
                    estado: CaseStatus.EN_REVISION,
                    extractedSchemaVersion: 'v4',
                    extractedData: expect.objectContaining({
                        extractionError: expect.stringContaining('Source file not found for case case-1'),
                        note: 'Extraccion fallida: archivo fuente no disponible',
                    }),
                }),
            }),
        );
        expect(txCaseEventCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    caseId: 'case-1',
                    type: EventType.DATA_UPDATED,
                }),
            }),
        );
    });
});
