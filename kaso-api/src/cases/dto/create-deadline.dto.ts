import { DeadlineType } from '@prisma/client';

export type CreateDeadlineDto = {
    type?: DeadlineType;
    dueAt: string;
    timezone?: string;
    label: string;
    sourceSnippet?: string | null;
    sourcePage?: number | null;
    confidence?: number | null;
};

