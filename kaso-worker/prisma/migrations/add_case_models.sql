-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('INGRESADO', 'EN_REVISION', 'EN_GESTION', 'CERRADO');

-- CreateEnum
CREATE TYPE "UrgencyLevel" AS ENUM ('VENCIDO', 'HOY', 'MANANA', 'PROXIMOS_7', 'NORMAL');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('CREATED', 'CLAIMED', 'UNCLAIMED', 'STATUS_CHANGED', 'DATA_UPDATED', 'DEADLINE_ADDED', 'DEADLINE_REMOVED', 'COMMENT_ADDED');

-- CreateEnum
CREATE TYPE "DeadlineType" AS ENUM ('VENCIMIENTO', 'AUDIENCIA', 'OTRO');

-- CreateTable
CREATE TABLE "Case" (
    "id" TEXT NOT NULL,
    "expediente" TEXT NOT NULL,
    "caratula" TEXT NOT NULL,
    "juzgado" TEXT NOT NULL,
    "estado" "CaseStatus" NOT NULL DEFAULT 'INGRESADO',
    "urgencia" "UrgencyLevel" NOT NULL DEFAULT 'NORMAL',
    "assignedUserId" TEXT,
    "proximoPlazo" TIMESTAMP(3),
    "extractedData" JSONB,
    "extractedSchemaVersion" TEXT,
    "sourceFileKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseEvent" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "actorId" TEXT,
    "type" "EventType" NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseDeadline" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "type" "DeadlineType" NOT NULL DEFAULT 'VENCIMIENTO',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
    "label" TEXT NOT NULL,
    "sourceSnippet" TEXT,
    "sourcePage" INTEGER,
    "confidence" DOUBLE PRECISION,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaseDeadline_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Case_expediente_key" ON "Case"("expediente");

-- CreateIndex
CREATE INDEX "Case_estado_idx" ON "Case"("estado");

-- CreateIndex
CREATE INDEX "Case_urgencia_idx" ON "Case"("urgencia");

-- CreateIndex
CREATE INDEX "Case_assignedUserId_idx" ON "Case"("assignedUserId");

-- CreateIndex
CREATE INDEX "Case_proximoPlazo_idx" ON "Case"("proximoPlazo");

-- CreateIndex
CREATE INDEX "CaseEvent_caseId_idx" ON "CaseEvent"("caseId");

-- CreateIndex
CREATE INDEX "CaseEvent_createdAt_idx" ON "CaseEvent"("createdAt");

-- CreateIndex
CREATE INDEX "CaseDeadline_caseId_idx" ON "CaseDeadline"("caseId");

-- CreateIndex
CREATE INDEX "CaseDeadline_dueAt_idx" ON "CaseDeadline"("dueAt");

-- AddForeignKey
ALTER TABLE "Case" ADD CONSTRAINT "Case_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseEvent" ADD CONSTRAINT "CaseEvent_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseEvent" ADD CONSTRAINT "CaseEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseDeadline" ADD CONSTRAINT "CaseDeadline_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseDeadline" ADD CONSTRAINT "CaseDeadline_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
