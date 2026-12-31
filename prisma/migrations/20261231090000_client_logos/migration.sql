-- Client logos uploaded from the dashboard (stored in the database; Railway's disk is not permanent)
CREATE TABLE "ClientLogo" (
    "client" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedBy" TEXT,
    CONSTRAINT "ClientLogo_pkey" PRIMARY KEY ("client")
);
