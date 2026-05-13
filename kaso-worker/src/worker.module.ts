import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { ExtractPdfProcessor } from './extract-pdf/extract-pdf.processor';
import { LlmAnalyzerService } from './llm/llm-analyzer.service';

@Module({
    imports: [PrismaModule],
    controllers: [],
    providers: [ExtractPdfProcessor, LlmAnalyzerService],
})
export class WorkerModule { }
