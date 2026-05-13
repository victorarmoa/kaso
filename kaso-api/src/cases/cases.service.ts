import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { CaseStatus, DeadlineType, EventType, Prisma, Role, UrgencyLevel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/auth-user.type';
import { UpdateCaseDto } from './dto/update-case.dto';
import { AdvanceCaseDto } from './dto/advance-case.dto';
import { QueuesService } from '../queues/queues.service';
import * as path from 'path';
import * as fs from 'fs/promises';
import { CreateDeadlineDto } from './dto/create-deadline.dto';
import { UpdateDeadlineDto } from './dto/update-deadline.dto';

const NEXT_STATUS: Record<CaseStatus, CaseStatus | null> = {
    INGRESADO: CaseStatus.EN_REVISION,
    EN_REVISION: CaseStatus.EN_GESTION,
    EN_GESTION: CaseStatus.CERRADO,
    CERRADO: null,
};

@Injectable()
export class CasesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly queuesService: QueuesService,
    ) {}

    async uploadCase(actor: AuthUser, file: Express.Multer.File) {
        if (!file) {
            throw new BadRequestException('File is required');
        }

        const sourceFileKey = path.basename(file.path);
        const baseName = path.parse(file.originalname).name;
        const expediente = `UPL-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

        const createdCase = await this.prisma.$transaction(async (tx) => {
            const nextCase = await tx.case.create({
                data: {
                    expediente,
                    caratula: baseName || 'Documento subido',
                    juzgado: 'A confirmar',
                    estado: CaseStatus.INGRESADO,
                    sourceFileKey,
                },
                include: {
                    assignedUser: {
                        select: { id: true, email: true, role: true },
                    },
                },
            });

            await tx.caseEvent.create({
                data: {
                    caseId: nextCase.id,
                    actorId: actor.userId,
                    type: EventType.CREATED,
                    payload: {
                        source: 'upload',
                        fileName: file.originalname,
                        sourceFileKey,
                    },
                },
            });

            return nextCase;
        });

        await this.queuesService.enqueueExtractPdf({
            caseId: createdCase.id,
            sourceFileKey,
            originalName: file.originalname,
        });

        return createdCase;
    }

    async listCases(query: { status?: string; q?: string; updatedAfter?: string }) {
        const where: Prisma.CaseWhereInput = {};

        if (query.status) {
            if (!Object.values(CaseStatus).includes(query.status as CaseStatus)) {
                throw new BadRequestException('Invalid status filter');
            }
            where.estado = query.status as CaseStatus;
        }

        if (query.q) {
            where.OR = [
                { expediente: { contains: query.q, mode: 'insensitive' } },
                { caratula: { contains: query.q, mode: 'insensitive' } },
                { juzgado: { contains: query.q, mode: 'insensitive' } },
            ];
        }

        if (query.updatedAfter) {
            const updatedAfterDate = new Date(query.updatedAfter);
            if (Number.isNaN(updatedAfterDate.getTime())) {
                throw new BadRequestException('Invalid updatedAfter filter');
            }
            where.updatedAt = { gt: updatedAfterDate };
        }

        return this.prisma.case.findMany({
            where,
            include: {
                assignedUser: {
                    select: { id: true, email: true, role: true },
                },
                deadlines: {
                    orderBy: { dueAt: 'asc' },
                    select: {
                        id: true,
                        type: true,
                        dueAt: true,
                        label: true,
                        sourceSnippet: true,
                        sourcePage: true,
                        confidence: true,
                    },
                },
            },
            orderBy: [{ proximoPlazo: 'asc' }, { updatedAt: 'desc' }],
        });
    }

    async claimCase(caseId: string, actor: AuthUser) {
        const caseExists = await this.prisma.case.findUnique({
            where: { id: caseId },
            select: { id: true, estado: true, assignedUserId: true },
        });

        if (!caseExists) {
            throw new NotFoundException('Case not found');
        }

        if (caseExists.estado === CaseStatus.CERRADO) {
            throw new ConflictException('Closed cases cannot be claimed');
        }

        const claimResult = await this.prisma.case.updateMany({
            where: {
                id: caseId,
                assignedUserId: null,
                estado: { not: CaseStatus.CERRADO },
            },
            data: {
                assignedUserId: actor.userId,
            },
        });

        if (claimResult.count === 0) {
            throw new ConflictException('Case is already assigned');
        }

        const updatedCase = await this.prisma.case.findUnique({
            where: { id: caseId },
            include: {
                assignedUser: {
                    select: { id: true, email: true, role: true },
                },
            },
        });

        await this.prisma.caseEvent.create({
            data: {
                caseId,
                actorId: actor.userId,
                type: EventType.CLAIMED,
                payload: { assignedUserId: actor.userId },
            },
        });

        return updatedCase;
    }

    async updateCase(caseId: string, actor: AuthUser, dto: UpdateCaseDto) {
        const currentCase = await this.prisma.case.findUnique({
            where: { id: caseId },
        });

        if (!currentCase) {
            throw new NotFoundException('Case not found');
        }

        this.ensureCanMutateCase(currentCase.assignedUserId, actor);

        const data: Prisma.CaseUpdateInput = {};
        const changedFields: string[] = [];

        if (dto.expediente !== undefined) {
            data.expediente = dto.expediente;
            changedFields.push('expediente');
        }
        if (dto.caratula !== undefined) {
            data.caratula = dto.caratula;
            changedFields.push('caratula');
        }
        if (dto.juzgado !== undefined) {
            data.juzgado = dto.juzgado;
            changedFields.push('juzgado');
        }
        if (dto.urgencia !== undefined) {
            data.urgencia = dto.urgencia;
            changedFields.push('urgencia');
        }
        if (dto.extractedData !== undefined) {
            data.extractedData = dto.extractedData as Prisma.InputJsonValue;
            changedFields.push('extractedData');
        }
        if (dto.extractedSchemaVersion !== undefined) {
            data.extractedSchemaVersion = dto.extractedSchemaVersion;
            changedFields.push('extractedSchemaVersion');
        }
        if (dto.proximoPlazo !== undefined) {
            if (dto.proximoPlazo === null) {
                data.proximoPlazo = null;
            } else {
                const nextDeadlineDate = new Date(dto.proximoPlazo);
                if (Number.isNaN(nextDeadlineDate.getTime())) {
                    throw new BadRequestException('Invalid proximoPlazo');
                }
                data.proximoPlazo = nextDeadlineDate;
            }
            changedFields.push('proximoPlazo');
        }

        if (changedFields.length === 0) {
            throw new BadRequestException('No updatable fields sent');
        }

        const updatedCase = await this.prisma.$transaction(async (tx) => {
            const nextCase = await tx.case.update({
                where: { id: caseId },
                data,
                include: {
                    assignedUser: {
                        select: { id: true, email: true, role: true },
                    },
                },
            });

            await tx.caseEvent.create({
                data: {
                    caseId,
                    actorId: actor.userId,
                    type: EventType.DATA_UPDATED,
                    payload: { changedFields },
                },
            });

            return nextCase;
        });

        return updatedCase;
    }

    async advanceCase(caseId: string, actor: AuthUser, dto: AdvanceCaseDto) {
        const currentCase = await this.prisma.case.findUnique({
            where: { id: caseId },
        });

        if (!currentCase) {
            throw new NotFoundException('Case not found');
        }

        this.ensureCanMutateCase(currentCase.assignedUserId, actor);

        const expectedNext = NEXT_STATUS[currentCase.estado];
        if (!expectedNext) {
            throw new ConflictException('Case is already closed');
        }

        if (dto.to && dto.to !== expectedNext) {
            throw new ConflictException(`Invalid status transition from ${currentCase.estado} to ${dto.to}`);
        }

        const nextStatus = dto.to ?? expectedNext;

        const advancedCase = await this.prisma.$transaction(async (tx) => {
            const updatedCase = await tx.case.update({
                where: { id: caseId },
                data: { estado: nextStatus },
                include: {
                    assignedUser: {
                        select: { id: true, email: true, role: true },
                    },
                },
            });

            await tx.caseEvent.create({
                data: {
                    caseId,
                    actorId: actor.userId,
                    type: EventType.STATUS_CHANGED,
                    payload: {
                        from: currentCase.estado,
                        to: nextStatus,
                    },
                },
            });

            return updatedCase;
        });

        return advancedCase;
    }

    async confirmExtraction(caseId: string, actor: AuthUser) {
        const currentCase = await this.prisma.case.findUnique({
            where: { id: caseId },
        });

        if (!currentCase) {
            throw new NotFoundException('Case not found');
        }

        this.ensureCanMutateCase(currentCase.assignedUserId, actor);

        if (currentCase.estado !== CaseStatus.EN_REVISION) {
            throw new ConflictException('Extraction confirmation is only allowed in EN_REVISION');
        }

        const baseExtractedData =
            currentCase.extractedData && typeof currentCase.extractedData === 'object' && !Array.isArray(currentCase.extractedData)
                ? (currentCase.extractedData as Prisma.JsonObject)
                : {};

        const confirmedCase = await this.prisma.$transaction(async (tx) => {
            const updatedCase = await tx.case.update({
                where: { id: caseId },
                data: {
                    estado: CaseStatus.EN_GESTION,
                    extractedData: {
                        ...baseExtractedData,
                        extractionConfirmation: {
                            confirmed: true,
                            confirmedBy: actor.userId,
                            confirmedAt: new Date().toISOString(),
                        },
                    },
                },
                include: {
                    assignedUser: {
                        select: { id: true, email: true, role: true },
                    },
                },
            });

            await tx.caseEvent.create({
                data: {
                    caseId,
                    actorId: actor.userId,
                    type: EventType.DATA_UPDATED,
                    payload: {
                        extractionConfirmed: true,
                    },
                },
            });

            await tx.caseEvent.create({
                data: {
                    caseId,
                    actorId: actor.userId,
                    type: EventType.STATUS_CHANGED,
                    payload: {
                        from: CaseStatus.EN_REVISION,
                        to: CaseStatus.EN_GESTION,
                        source: 'extraction_confirmation',
                    },
                },
            });

            return updatedCase;
        });

        return confirmedCase;
    }

    async reprocessExtraction(caseId: string, actor: AuthUser) {
        const currentCase = await this.prisma.case.findUnique({
            where: { id: caseId },
        });

        if (!currentCase) {
            throw new NotFoundException('Case not found');
        }

        this.ensureCanMutateCase(currentCase.assignedUserId, actor);

        if (!currentCase.sourceFileKey) {
            throw new ConflictException('Case has no source PDF to reprocess');
        }

        const extractedData =
            currentCase.extractedData && typeof currentCase.extractedData === 'object' && !Array.isArray(currentCase.extractedData)
                ? (currentCase.extractedData as Prisma.JsonObject)
                : {};
        const originalName =
            typeof extractedData.originalName === 'string' && extractedData.originalName.length > 0
                ? extractedData.originalName
                : currentCase.sourceFileKey;

        await this.queuesService.enqueueExtractPdf({
            caseId: currentCase.id,
            sourceFileKey: currentCase.sourceFileKey,
            originalName,
        });

        await this.prisma.caseEvent.create({
            data: {
                caseId: currentCase.id,
                actorId: actor.userId,
                type: EventType.DATA_UPDATED,
                payload: {
                    extractionReprocessRequested: true,
                    source: 'api.reprocess_extraction',
                    sourceFileKey: currentCase.sourceFileKey,
                },
            },
        });

        return {
            ok: true,
            caseId: currentCase.id,
            queuedAt: new Date().toISOString(),
        };
    }

    async cancelCaseCreation(caseId: string, actor: AuthUser) {
        const currentCase = await this.prisma.case.findUnique({
            where: { id: caseId },
            select: {
                id: true,
                estado: true,
                assignedUserId: true,
                sourceFileKey: true,
            },
        });

        if (!currentCase) {
            throw new NotFoundException('Case not found');
        }

        if (currentCase.estado !== CaseStatus.INGRESADO && currentCase.estado !== CaseStatus.EN_REVISION) {
            throw new ConflictException('Case creation can only be cancelled in INGRESADO or EN_REVISION');
        }

        const isAdmin = actor.role === Role.ADMIN;
        const isUnassigned = currentCase.assignedUserId === null;
        if (!isAdmin && !isUnassigned) {
            throw new ForbiddenException('Only ADMIN can cancel assigned cases');
        }

        await this.prisma.$transaction(async (tx) => {
            await tx.caseEvent.create({
                data: {
                    caseId: currentCase.id,
                    actorId: actor.userId,
                    type: EventType.DATA_UPDATED,
                    payload: {
                        creationCancelled: true,
                    },
                },
            });

            await tx.case.delete({
                where: { id: currentCase.id },
            });
        });

        if (currentCase.sourceFileKey) {
            const storageDir = process.env.STORAGE_DIR || path.resolve(process.cwd(), 'storage', 'pdfs');
            const filePath = path.resolve(storageDir, currentCase.sourceFileKey);
            await fs.unlink(filePath).catch(() => undefined);
        }

        return { ok: true, caseId };
    }

    async getCaseEvents(caseId: string, after?: string) {
        const caseExists = await this.prisma.case.findUnique({
            where: { id: caseId },
            select: { id: true },
        });

        if (!caseExists) {
            throw new NotFoundException('Case not found');
        }

        let createdAtFilter: Date | undefined;
        if (after) {
            const parsedAfter = new Date(after);
            if (Number.isNaN(parsedAfter.getTime())) {
                throw new BadRequestException('Invalid after filter');
            }
            createdAtFilter = parsedAfter;
        }

        return this.prisma.caseEvent.findMany({
            where: {
                caseId,
                ...(createdAtFilter ? { createdAt: { gt: createdAtFilter } } : {}),
            },
            include: {
                actor: {
                    select: { id: true, email: true, role: true },
                },
            },
            orderBy: { createdAt: 'asc' },
        });
    }

    async addDeadline(caseId: string, actor: AuthUser, dto: CreateDeadlineDto) {
        const currentCase = await this.prisma.case.findUnique({
            where: { id: caseId },
        });

        if (!currentCase) {
            throw new NotFoundException('Case not found');
        }

        this.ensureCanMutateCase(currentCase.assignedUserId, actor);

        const dueAt = this.parseDueAt(dto.dueAt);

        const deadline = await this.prisma.$transaction(async (tx) => {
            const created = await tx.caseDeadline.create({
                data: {
                    caseId,
                    type: dto.type ?? DeadlineType.VENCIMIENTO,
                    dueAt,
                    timezone: dto.timezone ?? 'America/Argentina/Buenos_Aires',
                    label: dto.label.trim(),
                    sourceSnippet: dto.sourceSnippet ?? null,
                    sourcePage: dto.sourcePage ?? null,
                    confidence: dto.confidence ?? null,
                    createdByUserId: actor.userId,
                },
            });

            await this.recomputeCaseTiming(tx, caseId);

            await tx.caseEvent.create({
                data: {
                    caseId,
                    actorId: actor.userId,
                    type: EventType.DEADLINE_ADDED,
                    payload: {
                        deadlineId: created.id,
                        type: created.type,
                        dueAt: created.dueAt.toISOString(),
                        label: created.label,
                    },
                },
            });

            return created;
        });

        return deadline;
    }

    async updateDeadline(deadlineId: string, actor: AuthUser, dto: UpdateDeadlineDto) {
        const deadline = await this.prisma.caseDeadline.findUnique({
            where: { id: deadlineId },
            include: {
                case: {
                    select: { id: true, assignedUserId: true },
                },
            },
        });

        if (!deadline) {
            throw new NotFoundException('Deadline not found');
        }

        this.ensureCanMutateCase(deadline.case.assignedUserId, actor);

        const data: Prisma.CaseDeadlineUpdateInput = {};
        const changedFields: string[] = [];

        if (dto.type !== undefined) {
            data.type = dto.type;
            changedFields.push('type');
        }
        if (dto.dueAt !== undefined) {
            data.dueAt = this.parseDueAt(dto.dueAt);
            changedFields.push('dueAt');
        }
        if (dto.timezone !== undefined) {
            data.timezone = dto.timezone;
            changedFields.push('timezone');
        }
        if (dto.label !== undefined) {
            if (!dto.label.trim()) {
                throw new BadRequestException('label is required');
            }
            data.label = dto.label.trim();
            changedFields.push('label');
        }
        if (dto.sourceSnippet !== undefined) {
            data.sourceSnippet = dto.sourceSnippet;
            changedFields.push('sourceSnippet');
        }
        if (dto.sourcePage !== undefined) {
            data.sourcePage = dto.sourcePage;
            changedFields.push('sourcePage');
        }
        if (dto.confidence !== undefined) {
            data.confidence = dto.confidence;
            changedFields.push('confidence');
        }

        if (changedFields.length === 0) {
            throw new BadRequestException('No updatable fields sent');
        }

        const updated = await this.prisma.$transaction(async (tx) => {
            const nextDeadline = await tx.caseDeadline.update({
                where: { id: deadlineId },
                data,
            });

            await this.recomputeCaseTiming(tx, deadline.case.id);

            await tx.caseEvent.create({
                data: {
                    caseId: deadline.case.id,
                    actorId: actor.userId,
                    type: EventType.DATA_UPDATED,
                    payload: {
                        deadlineUpdated: true,
                        deadlineId,
                        changedFields,
                    },
                },
            });

            return nextDeadline;
        });

        return updated;
    }

    async deleteDeadline(deadlineId: string, actor: AuthUser) {
        const deadline = await this.prisma.caseDeadline.findUnique({
            where: { id: deadlineId },
            include: {
                case: {
                    select: { id: true, assignedUserId: true },
                },
            },
        });

        if (!deadline) {
            throw new NotFoundException('Deadline not found');
        }

        this.ensureCanMutateCase(deadline.case.assignedUserId, actor);

        await this.prisma.$transaction(async (tx) => {
            await tx.caseDeadline.delete({
                where: { id: deadlineId },
            });

            await this.recomputeCaseTiming(tx, deadline.case.id);

            await tx.caseEvent.create({
                data: {
                    caseId: deadline.case.id,
                    actorId: actor.userId,
                    type: EventType.DEADLINE_REMOVED,
                    payload: {
                        deadlineId,
                    },
                },
            });
        });

        return { ok: true };
    }

    private ensureCanMutateCase(assignedUserId: string | null, actor: AuthUser) {
        const isAdmin = actor.role === Role.ADMIN;
        const isAssignedUser = assignedUserId === actor.userId;
        if (!isAssignedUser && !isAdmin) {
            throw new ForbiddenException('Only assigned user can modify this case');
        }
    }

    private parseDueAt(input: string): Date {
        if (!input) {
            throw new BadRequestException('dueAt is required');
        }

        const dueAt = new Date(input);
        if (Number.isNaN(dueAt.getTime())) {
            throw new BadRequestException('Invalid dueAt');
        }

        return dueAt;
    }

    private async recomputeCaseTiming(tx: Prisma.TransactionClient, caseId: string) {
        const nextDeadline = await tx.caseDeadline.findFirst({
            where: { caseId },
            orderBy: { dueAt: 'asc' },
        });

        const now = new Date();
        const urgency = this.computeUrgency(nextDeadline?.dueAt ?? null, now);

        await tx.case.update({
            where: { id: caseId },
            data: {
                proximoPlazo: nextDeadline?.dueAt ?? null,
                urgencia: urgency,
            },
        });
    }

    private computeUrgency(nextDeadlineAt: Date | null, now: Date): UrgencyLevel {
        if (!nextDeadlineAt) {
            return UrgencyLevel.NORMAL;
        }

        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);

        const startOfTomorrow = new Date(startOfToday);
        startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

        const startOfDayAfterTomorrow = new Date(startOfTomorrow);
        startOfDayAfterTomorrow.setDate(startOfDayAfterTomorrow.getDate() + 1);

        const startOfIn7Days = new Date(startOfToday);
        startOfIn7Days.setDate(startOfIn7Days.getDate() + 8);

        if (nextDeadlineAt < startOfToday) {
            return UrgencyLevel.VENCIDO;
        }

        if (nextDeadlineAt < startOfTomorrow) {
            return UrgencyLevel.HOY;
        }

        if (nextDeadlineAt < startOfDayAfterTomorrow) {
            return UrgencyLevel.MANANA;
        }

        if (nextDeadlineAt < startOfIn7Days) {
            return UrgencyLevel.PROXIMOS_7;
        }

        return UrgencyLevel.NORMAL;
    }
}
