import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CaseStatus, EventType } from '@prisma/client';
import { Job, Worker } from 'bullmq';
import * as fs from 'fs/promises';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { CedulaParsedData, CedulaParser, CedulaParserError } from './cedula-parser';
import { extractOrderedPdfLines } from './pdf-text-rebuilder';
import { LlmAnalyzerService, LlmAnalysis } from '../llm/llm-analyzer.service';

const EXTRACT_PDF_QUEUE = 'extract_pdf';
const EXTRACT_PDF_JOB = 'extract_pdf_job';
const EXTRACTION_SCHEMA_VERSION = 'v4';

type ExtractPdfJobData = {
    caseId: string;
    sourceFileKey: string;
    originalName: string;
};

@Injectable()
export class ExtractPdfProcessor implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(ExtractPdfProcessor.name);
    private worker: Worker<ExtractPdfJobData> | null = null;
    private readonly fileReadAttempts = 8;
    private readonly fileReadDelayMs = 400;
    private readonly parser = new CedulaParser();

    constructor(
        private readonly prisma: PrismaService,
        private readonly llmAnalyzer: LlmAnalyzerService,
    ) {}

    async onModuleInit() {
        const connection = { url: process.env.REDIS_URL || 'redis://localhost:6379' };
        this.worker = new Worker<ExtractPdfJobData>(
            EXTRACT_PDF_QUEUE,
            async (job) => {
                await this.handleExtractPdf(job);
            },
            { connection, concurrency: 1 },
        );

        this.worker.on('completed', (job) => {
            this.logger.log(`Job completed: ${job.id}`);
        });

        this.worker.on('failed', (job, err) => {
            this.logger.error(`Job failed: ${job?.id}`, err?.stack || err?.message);
        });
    }

    async onModuleDestroy() {
        if (this.worker) {
            await this.worker.close();
        }
    }

    private async handleExtractPdf(job: Job<ExtractPdfJobData>) {
        if (job.name !== EXTRACT_PDF_JOB) {
            return;
        }

        const { caseId, sourceFileKey, originalName } = job.data;
        const storageDir = process.env.STORAGE_DIR || path.resolve(process.cwd(), 'storage', 'pdfs');
        const filePath = path.resolve(storageDir, sourceFileKey);

        const currentCase = await this.prisma.case.findUnique({ where: { id: caseId } });
        if (!currentCase) {
            this.logger.warn(`Case not found for extract job: ${caseId}`);
            return;
        }

        let fileBuffer: Buffer;
        let fileStatsSize = 0;
        try {
            fileBuffer = await this.readFileWithRetry(filePath, caseId);
            const fileStats = await fs.stat(filePath);
            fileStatsSize = fileStats.size;
        } catch (error) {
            await this.persistExtractionResult({
                caseId,
                currentStatus: currentCase.estado,
                sourceFileKey,
                originalName,
                fileSize: fileStatsSize,
                extractedTextPreview: '',
                fields: [],
                structuredData: null,
                extractionError: error instanceof Error ? error.message : 'Source file unavailable',
                llmAnalysis: null,
                llmError: null,
                requiereRevisionManual: true,
                note: 'Extraccion fallida: archivo fuente no disponible',
            });
            return;
        }

        const orderedLines = await extractOrderedPdfLines(fileBuffer);
        const normalizedText = orderedLines.join('\n');
        let extractedFields: Array<{ key: string; label: string; value: string; confidence: number }> = [];
        let structuredData: CedulaParsedData | null = null;
        let extractionError: string | null = null;
        let llmAnalysis: LlmAnalysis | null = null;
        let llmError: string | null = null;
        let requiereRevisionManual = false;
        try {
            const parsedCedula = this.parser.parse(orderedLines);
            structuredData = this.parser.toStructuredJson(parsedCedula);
            extractedFields = this.parser.toExtractionFields(parsedCedula);
        } catch (error) {
            if (error instanceof CedulaParserError) {
                extractionError = error.message;
                this.logger.warn(`Parser warning for case ${caseId}: ${error.message}`);
            } else {
                throw error;
            }
        }

        const llmResult = await this.llmAnalyzer.analyzePdf(fileBuffer);
        llmAnalysis = llmResult.analysis;
        llmError = llmResult.error;
        requiereRevisionManual = Boolean(llmError) || Boolean(llmAnalysis?.requiereRevisionManual);

        await this.persistExtractionResult({
            caseId,
            currentStatus: currentCase.estado,
            sourceFileKey,
            originalName,
            fileSize: fileStatsSize,
            extractedTextPreview: normalizedText.slice(0, 800),
            fields: extractedFields,
            structuredData,
            extractionError,
            llmAnalysis,
            llmError,
            requiereRevisionManual,
            note: extractionError ? 'Extraccion incompleta: requiere validacion manual' : 'Extraccion completada',
        });
    }

    private async persistExtractionResult(params: {
        caseId: string;
        currentStatus: CaseStatus;
        sourceFileKey: string;
        originalName: string;
        fileSize: number;
        extractedTextPreview: string;
        fields: Array<{ key: string; label: string; value: string; confidence: number }>;
        structuredData: CedulaParsedData | null;
        extractionError: string | null;
        llmAnalysis: LlmAnalysis | null;
        llmError: string | null;
        requiereRevisionManual: boolean;
        note: string;
    }) {
        const {
            caseId,
            currentStatus,
            sourceFileKey,
            originalName,
            fileSize,
            extractedTextPreview,
            fields,
            structuredData,
            extractionError,
            llmAnalysis,
            llmError,
            requiereRevisionManual,
            note,
        } = params;
        const nextStatus = currentStatus === CaseStatus.INGRESADO ? CaseStatus.EN_REVISION : currentStatus;

        await this.prisma.$transaction(async (tx) => {
            const nextExpediente = structuredData?.expediente ? `ka-${structuredData.expediente}` : null;
            const updateData = {
                estado: nextStatus,
                extractedSchemaVersion: EXTRACTION_SCHEMA_VERSION,
                ...(nextExpediente ? { expediente: nextExpediente } : {}),
                extractedData: {
                    source: 'worker.extract_pdf',
                    originalName,
                    sourceFileKey,
                    fileSize,
                    extractedTextPreview,
                    parser: 'CedulaParser',
                    structured: structuredData,
                    extractionError,
                    fields,
                    llmProvider: 'vertexai',
                    llmModel: 'gemini-2.5-flash',
                    ...llmAnalysis,
                    requiereRevisionManual: requiereRevisionManual || undefined,
                    llmError,
                    processedAt: new Date().toISOString(),
                    note,
                },
            } as const;

            try {
                await tx.case.update({
                    where: { id: caseId },
                    data: updateData as any,
                });
            } catch (err) {
                // `expediente` es unique. Si ya existe (mismo expediente en otro caso),
                // no abortamos el job: persistimos el resto y dejamos el expediente anterior.
                if (nextExpediente) {
                    this.logger.warn(
                        `Unable to update expediente for case ${caseId} to ${nextExpediente}: ${
                            err instanceof Error ? err.message : 'unknown error'
                        }`,
                    );
                }
                await tx.case.update({
                    where: { id: caseId },
                    data: {
                        estado: nextStatus,
                        extractedSchemaVersion: EXTRACTION_SCHEMA_VERSION,
                        extractedData: updateData.extractedData as any,
                    },
                });
            }

            await tx.caseEvent.create({
                data: {
                    caseId,
                    type: EventType.DATA_UPDATED,
                    payload: {
                        source: 'worker.extract_pdf',
                        extractedSchemaVersion: EXTRACTION_SCHEMA_VERSION,
                        extractedFieldCount: fields.length,
                        extractionError,
                        llmOk: Boolean(llmAnalysis) && !llmError,
                        requiereRevisionManual,
                    },
                },
            });

            if (nextStatus !== currentStatus) {
                await tx.caseEvent.create({
                    data: {
                        caseId,
                        type: EventType.STATUS_CHANGED,
                        payload: {
                            from: currentStatus,
                            to: nextStatus,
                            source: 'worker.extract_pdf',
                        },
                    },
                });
            }
        });
    }

    private async readFileWithRetry(filePath: string, caseId: string): Promise<Buffer> {
        let lastError: unknown = null;

        for (let attempt = 1; attempt <= this.fileReadAttempts; attempt++) {
            try {
                return await fs.readFile(filePath);
            } catch (error) {
                lastError = error;
                if (attempt < this.fileReadAttempts) {
                    await this.sleep(this.fileReadDelayMs);
                    continue;
                }
            }
        }

        const reason = lastError instanceof Error ? lastError.message : 'unknown error';
        throw new Error(`Source file not found for case ${caseId}: ${filePath} (${reason})`);
    }

    private async sleep(ms: number): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, ms));
    }
}
