import { UrgencyLevel } from '@prisma/client';

export type UpdateCaseDto = {
    expediente?: string;
    caratula?: string;
    juzgado?: string;
    urgencia?: UrgencyLevel;
    proximoPlazo?: string | null;
    extractedData?: unknown;
    extractedSchemaVersion?: string | null;
};
