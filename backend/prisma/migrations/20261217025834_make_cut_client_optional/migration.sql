-- Un corte "al paso" (Corte rapido) se puede registrar sin cliente.
-- La clave foranea queda igual (RESTRICT): un cliente con cortes no se borra.
ALTER TABLE "cuts" ALTER COLUMN "clientId" DROP NOT NULL;
