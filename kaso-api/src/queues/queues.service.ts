import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';

const EXTRACT_PDF_QUEUE = 'extract_pdf';
const EXTRACT_PDF_JOB = 'extract_pdf_job';

type ExtractPdfJobData = {
    caseId: string;
    sourceFileKey: string;
    originalName: string;
};

@Injectable()
export class QueuesService implements OnModuleDestroy {
    private readonly connection = {
        url: process.env.REDIS_URL || 'redis://localhost:6379',
    };

    private readonly extractPdfQueue = new Queue(EXTRACT_PDF_QUEUE, {
        connection: this.connection,
    });

    async enqueueExtractPdf(data: ExtractPdfJobData) {
        await this.extractPdfQueue.add(EXTRACT_PDF_JOB, data, {
            removeOnComplete: 1000,
            removeOnFail: 1000,
            attempts: 3,
            backoff: {
                type: 'exponential',
                delay: 1000,
            },
        });
    }

    async onModuleDestroy() {
        await this.extractPdfQueue.close();
    }
}
