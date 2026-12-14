-- Contract mapping: the project's "Contract & CRM Link" fields and a read-only copy of Zoho Contracts.
-- Additive only (new nullable columns and a new table).

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "contractLink" TEXT,
ADD COLUMN     "contractName" TEXT,
ADD COLUMN     "contractStart" TIMESTAMP(3),
ADD COLUMN     "contractEnd" TIMESTAMP(3),
ADD COLUMN     "crmDealLink" TEXT;

-- CreateIndex
CREATE INDEX "Project_contractId_idx" ON "Project"("contractId");

-- CreateTable
CREATE TABLE "Contract" (
    "apiName" TEXT NOT NULL,
    "contractId" TEXT,
    "name" TEXT NOT NULL,
    "typeApi" TEXT,
    "typeName" TEXT,
    "status" TEXT NOT NULL,
    "counterparty" TEXT,
    "ownerName" TEXT,
    "ownerEmail" TEXT,
    "createdOn" TIMESTAMP(3),
    "endsOn" TIMESTAMP(3),
    "amount" TEXT,
    "masterApiName" TEXT,
    "masterContractId" TEXT,
    "obligations" JSONB NOT NULL,
    "modifiedAt" TEXT,
    "removedAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("apiName")
);

-- CreateIndex
CREATE INDEX "Contract_contractId_idx" ON "Contract"("contractId");
