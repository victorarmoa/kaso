import { CaseStatus } from '@prisma/client';

export type AdvanceCaseDto = {
    to?: CaseStatus;
};
