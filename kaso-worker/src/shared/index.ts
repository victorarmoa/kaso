export const SHARED_CONSTANT = 'kaso-shared';
export const EXTRACT_PDF_QUEUE = 'extract_pdf';
export const EXTRACT_PDF_JOB = 'extract_pdf_job';

export enum UserRole {
    ADMIN = 'ADMIN',
    USER = 'USER',
}

export type ExtractPdfJobData = {
    caseId: string;
    sourceFileKey: string;
    originalName: string;
};
