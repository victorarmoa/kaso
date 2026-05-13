import { DeadlineType } from '@prisma/client';

export type UpdateDeadlineDto = {
    type?: DeadlineType;
    dueAt?: string;
    timezone?: string;
    label?: string;
    sourceSnippet?: string | null;
    sourcePage?: number | null;
    confidence?: number | null;
};

