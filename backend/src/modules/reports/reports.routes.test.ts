import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Se prueba quien puede pedir cada reporte; el rol llega por header en lugar de
// un token y el contenido del archivo no interesa.
vi.mock('../../middleware/auth.js', () => ({
  verifyToken: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, { user: { id: 'u1', role: req.header('x-role') } });
    next();
  },
}));
vi.mock('../../middleware/requirePlan.js', () => ({
  requirePlan: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('./reports.controller.js', () => {
  const ok = async (_req: Request, res: Response) => void res.sendStatus(200);
  return {
    getStockReportHandler: ok,
    exportStockReportHandler: ok,
    exportContableReportHandler: ok,
    exportVentasCortesReportHandler: ok,
  };
});

import { errorHandler } from '../../middleware/errorHandler.js';
import { reportsRouter } from './reports.routes.js';

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express().use(reportsRouter).use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const pedir = async (path: string, role: string) =>
  (await fetch(base + path, { headers: { 'x-role': role } })).status;

describe('permisos de reportes', () => {
  it.each(['/contable/export', '/ventas-cortes/export'])('%s es solo para quien gestiona', async (path) => {
    expect(await pedir(path, 'DEV')).toBe(200);
    expect(await pedir(path, 'ENCARGADO')).toBe(200);
    expect(await pedir(path, 'BARBERO')).toBe(403);
  });

  it.each(['/stock', '/stock/export'])('%s lo ven todos los roles', async (path) => {
    expect(await pedir(path, 'BARBERO')).toBe(200);
  });
});
