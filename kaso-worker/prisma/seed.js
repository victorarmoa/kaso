const { PrismaClient, Role, CaseStatus, UrgencyLevel, EventType } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
    const passwordHash = await bcrypt.hash('kaso123', 10);

    const admin = await prisma.user.upsert({
        where: { email: 'admin@kaso.com' },
        update: {},
        create: {
            email: 'admin@kaso.com',
            passwordHash,
            role: Role.ADMIN,
            active: true,
        },
    });

    const user = await prisma.user.upsert({
        where: { email: 'user@kaso.com' },
        update: {},
        create: {
            email: 'user@kaso.com',
            passwordHash,
            role: Role.USER,
            active: true,
        },
    });

    const cases = [
        {
            expediente: 'EXP-2026-0001',
            caratula: 'Gomez c/ Perez s/ Danos',
            juzgado: 'Civil 1',
            estado: CaseStatus.EN_GESTION,
            urgencia: UrgencyLevel.VENCIDO,
            assignedUserId: admin.id,
            proximoPlazo: new Date('2026-02-12T13:00:00.000Z'),
        },
        {
            expediente: 'EXP-2026-0002',
            caratula: 'Banco SA c/ Lopez s/ Ejecutivo',
            juzgado: 'Comercial 5',
            estado: CaseStatus.EN_REVISION,
            urgencia: UrgencyLevel.HOY,
            assignedUserId: user.id,
            proximoPlazo: new Date('2026-02-13T18:00:00.000Z'),
        },
        {
            expediente: 'EXP-2026-0003',
            caratula: 'Martinez s/ Sucesion',
            juzgado: 'Familia 2',
            estado: CaseStatus.INGRESADO,
            urgencia: UrgencyLevel.NORMAL,
            assignedUserId: null,
            proximoPlazo: null,
        },
    ];

    const upsertedCases = [];
    for (const caseInput of cases) {
        const upsertedCase = await prisma.case.upsert({
            where: { expediente: caseInput.expediente },
            update: {
                caratula: caseInput.caratula,
                juzgado: caseInput.juzgado,
                estado: caseInput.estado,
                urgencia: caseInput.urgencia,
                assignedUserId: caseInput.assignedUserId,
                proximoPlazo: caseInput.proximoPlazo,
            },
            create: caseInput,
        });
        upsertedCases.push(upsertedCase);
    }

    const existingCreatedEvents = await prisma.caseEvent.findMany({
        where: {
            type: EventType.CREATED,
            payload: { path: ['source'], equals: 'seed' },
        },
        select: { caseId: true },
    });

    const existingCaseIds = new Set(existingCreatedEvents.map((event) => event.caseId));

    const eventsToCreate = [];
    for (const currentCase of upsertedCases) {
        if (existingCaseIds.has(currentCase.id)) {
            continue;
        }

        const actorId = currentCase.assignedUserId || admin.id;
        eventsToCreate.push({
            caseId: currentCase.id,
            actorId,
            type: EventType.CREATED,
            payload: { source: 'seed' },
        });
    }

    if (eventsToCreate.length > 0) {
        await prisma.caseEvent.createMany({ data: eventsToCreate });
    }

    console.log({
        users: [admin.email, user.email],
        seededCases: upsertedCases.map((item) => item.expediente),
        createdEvents: eventsToCreate.length,
    });
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
