import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
} from '@nestjs/common';
import { CaseStatus, DeadlineType, EventType, Role, UrgencyLevel } from '@prisma/client';
import { CasesService } from './cases.service';

describe('CasesService', () => {
    const actorUser = { userId: 'user-1', email: 'user@kaso.com', role: Role.USER };
    const actorAdmin = { userId: 'admin-1', email: 'admin@kaso.com', role: Role.ADMIN };

    let service: CasesService;
    let prisma: any;
    let queuesService: any;

    beforeEach(() => {
        prisma = {
            case: {
                findMany: jest.fn(),
                findUnique: jest.fn(),
                updateMany: jest.fn(),
                update: jest.fn(),
            },
            caseDeadline: {
                create: jest.fn(),
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                update: jest.fn(),
                delete: jest.fn(),
            },
            caseEvent: {
                create: jest.fn(),
                findMany: jest.fn(),
            },
            $transaction: jest.fn(),
        };
        queuesService = {
            enqueueExtractPdf: jest.fn(),
        };

        service = new CasesService(prisma, queuesService);
    });

    it('listCases should reject invalid status filter', async () => {
        await expect(service.listCases({ status: 'INVALID' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('claimCase should assign an unassigned case and append audit event', async () => {
        prisma.case.findUnique
            .mockResolvedValueOnce({ id: 'case-1', estado: CaseStatus.INGRESADO, assignedUserId: null })
            .mockResolvedValueOnce({
                id: 'case-1',
                estado: CaseStatus.INGRESADO,
                assignedUserId: actorUser.userId,
                assignedUser: { id: actorUser.userId, email: actorUser.email, role: actorUser.role },
            });
        prisma.case.updateMany.mockResolvedValue({ count: 1 });
        prisma.caseEvent.create.mockResolvedValue({ id: 'event-1' });

        const result = await service.claimCase('case-1', actorUser);

        expect(prisma.case.updateMany).toHaveBeenCalledWith({
            where: {
                id: 'case-1',
                assignedUserId: null,
                estado: { not: CaseStatus.CERRADO },
            },
            data: { assignedUserId: actorUser.userId },
        });
        expect(prisma.caseEvent.create).toHaveBeenCalledWith({
            data: {
                caseId: 'case-1',
                actorId: actorUser.userId,
                type: EventType.CLAIMED,
                payload: { assignedUserId: actorUser.userId },
            },
        });
        expect(result.assignedUserId).toBe(actorUser.userId);
    });

    it('claimCase should fail if case is already assigned (atomic claim conflict)', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            estado: CaseStatus.INGRESADO,
            assignedUserId: null,
        });
        prisma.case.updateMany.mockResolvedValue({ count: 0 });

        await expect(service.claimCase('case-1', actorUser)).rejects.toBeInstanceOf(ConflictException);
    });

    it('updateCase should only allow assigned user or admin', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: 'someone-else',
            estado: CaseStatus.EN_REVISION,
        });

        await expect(service.updateCase('case-1', actorUser, { caratula: 'Nueva' })).rejects.toBeInstanceOf(
            ForbiddenException,
        );
    });

    it('updateCase should save fields and append DATA_UPDATED event', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            estado: CaseStatus.EN_REVISION,
        });
        prisma.$transaction.mockImplementation(async (fn: any) => {
            const tx = {
                case: {
                    update: jest.fn().mockResolvedValue({
                        id: 'case-1',
                        caratula: 'Actualizada',
                        urgencia: UrgencyLevel.HOY,
                    }),
                },
                caseEvent: {
                    create: jest.fn().mockResolvedValue({ id: 'event-2' }),
                },
            };
            return fn(tx);
        });

        const result = await service.updateCase('case-1', actorUser, {
            caratula: 'Actualizada',
            urgencia: UrgencyLevel.HOY,
        });

        expect(result.caratula).toBe('Actualizada');
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('advanceCase should move status forward and append STATUS_CHANGED event', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            estado: CaseStatus.INGRESADO,
        });
        prisma.$transaction.mockImplementation(async (fn: any) => {
            const tx = {
                case: {
                    update: jest.fn().mockResolvedValue({
                        id: 'case-1',
                        estado: CaseStatus.EN_REVISION,
                    }),
                },
                caseEvent: {
                    create: jest.fn().mockResolvedValue({ id: 'event-3' }),
                },
            };
            return fn(tx);
        });

        const result = await service.advanceCase('case-1', actorUser, {});
        expect(result.estado).toBe(CaseStatus.EN_REVISION);
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('advanceCase should reject invalid explicit transition', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            estado: CaseStatus.INGRESADO,
        });

        await expect(service.advanceCase('case-1', actorUser, { to: CaseStatus.CERRADO })).rejects.toBeInstanceOf(
            ConflictException,
        );
    });

    it('advanceCase should allow admin override when not assigned', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: 'another-user',
            estado: CaseStatus.EN_REVISION,
        });
        prisma.$transaction.mockImplementation(async (fn: any) => {
            const tx = {
                case: {
                    update: jest.fn().mockResolvedValue({
                        id: 'case-1',
                        estado: CaseStatus.EN_GESTION,
                    }),
                },
                caseEvent: {
                    create: jest.fn().mockResolvedValue({ id: 'event-4' }),
                },
            };
            return fn(tx);
        });

        const result = await service.advanceCase('case-1', actorAdmin, {});
        expect(result.estado).toBe(CaseStatus.EN_GESTION);
    });

    it('getCaseEvents should reject invalid after filter', async () => {
        prisma.case.findUnique.mockResolvedValue({ id: 'case-1' });

        await expect(service.getCaseEvents('case-1', 'not-a-date')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('confirmExtraction should move EN_REVISION to EN_GESTION and append audit events', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            estado: CaseStatus.EN_REVISION,
            extractedData: { source: 'worker.extract_pdf' },
        });

        prisma.$transaction.mockImplementation(async (fn: any) => {
            const tx = {
                case: {
                    update: jest.fn().mockResolvedValue({
                        id: 'case-1',
                        estado: CaseStatus.EN_GESTION,
                    }),
                },
                caseEvent: {
                    create: jest.fn().mockResolvedValue({ id: 'event-5' }),
                },
            };
            return fn(tx);
        });

        const result = await service.confirmExtraction('case-1', actorUser);

        expect(result.estado).toBe(CaseStatus.EN_GESTION);
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('confirmExtraction should fail if case is not in EN_REVISION', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            estado: CaseStatus.INGRESADO,
            extractedData: null,
        });

        await expect(service.confirmExtraction('case-1', actorUser)).rejects.toBeInstanceOf(ConflictException);
    });

    it('reprocessExtraction should enqueue extraction and append audit event', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            sourceFileKey: 'file.pdf',
            extractedData: { originalName: 'original.pdf' },
        });
        prisma.caseEvent.create.mockResolvedValue({ id: 'event-6' });

        const result = await service.reprocessExtraction('case-1', actorUser);

        expect(queuesService.enqueueExtractPdf).toHaveBeenCalledWith({
            caseId: 'case-1',
            sourceFileKey: 'file.pdf',
            originalName: 'original.pdf',
        });
        expect(prisma.caseEvent.create).toHaveBeenCalledWith({
            data: {
                caseId: 'case-1',
                actorId: actorUser.userId,
                type: EventType.DATA_UPDATED,
                payload: {
                    extractionReprocessRequested: true,
                    source: 'api.reprocess_extraction',
                    sourceFileKey: 'file.pdf',
                },
            },
        });
        expect(result.ok).toBe(true);
    });

    it('reprocessExtraction should fail when sourceFileKey is missing', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
            sourceFileKey: null,
            extractedData: null,
        });

        await expect(service.reprocessExtraction('case-1', actorUser)).rejects.toBeInstanceOf(ConflictException);
    });

    it('addDeadline should create deadline and recompute case urgency/next deadline', async () => {
        prisma.case.findUnique.mockResolvedValue({
            id: 'case-1',
            assignedUserId: actorUser.userId,
        });

        prisma.$transaction.mockImplementation(async (fn: any) => {
            const tx = {
                caseDeadline: {
                    create: jest.fn().mockResolvedValue({
                        id: 'dl-1',
                        caseId: 'case-1',
                        type: DeadlineType.VENCIMIENTO,
                        dueAt: new Date('2026-02-16T12:00:00.000Z'),
                        label: 'Audiencia',
                    }),
                    findFirst: jest.fn().mockResolvedValue({
                        id: 'dl-1',
                        dueAt: new Date('2026-02-16T12:00:00.000Z'),
                    }),
                },
                case: {
                    update: jest.fn().mockResolvedValue({ id: 'case-1' }),
                },
                caseEvent: {
                    create: jest.fn().mockResolvedValue({ id: 'event-dl-1' }),
                },
            };
            return fn(tx);
        });

        const result = await service.addDeadline('case-1', actorUser, {
            dueAt: '2026-02-16T12:00:00.000Z',
            label: 'Audiencia',
        });

        expect(result.id).toBe('dl-1');
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('updateDeadline should reject empty payload', async () => {
        prisma.caseDeadline.findUnique.mockResolvedValue({
            id: 'dl-1',
            case: {
                id: 'case-1',
                assignedUserId: actorUser.userId,
            },
        });

        await expect(service.updateDeadline('dl-1', actorUser, {})).rejects.toBeInstanceOf(BadRequestException);
    });
});
