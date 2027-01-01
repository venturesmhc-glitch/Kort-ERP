import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Se prueba quien entra a Compras (proveedores y ordenes): el rol llega por
// header en lugar de un token, y los controladores no hacen nada.
const sinEfecto = vi.hoisted(() => (modulo: object) => {
  const ok = async (_req: Request, res: Response) => void res.sendStatus(200);
  return Object.fromEntries(Object.keys(modulo).map((nombre) => [nombre, ok]));
});

vi.mock('../../middleware/auth.js', () => ({
  verifyToken: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, { user: { id: 'u1', role: req.header('x-role') } });
    next();
  },
}));
vi.mock('../../middleware/requirePlan.js', () => ({
  requirePlan: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('./purchase-orders.controller.js', async (original) => sinEfecto(await original()));
vi.mock('../suppliers/suppliers.controller.js', async (original) => sinEfecto(await original()));

import { errorHandler } from '../../middleware/errorHandler.js';
import { suppliersRouter } from '../suppliers/suppliers.routes.js';
import { purchaseOrdersRouter } from './purchase-orders.routes.js';

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express()
    .use('/suppliers', suppliersRouter)
    .use('/purchase-orders', purchaseOrdersRouter)
    .use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

describe('permisos de Compras', () => {
  it.each([
    ['GET', '/suppliers'],
    ['GET', '/suppliers/articles-catalog'],
    ['POST', '/suppliers'],
    ['DELETE', '/suppliers/1'],
    ['GET', '/purchase-orders'],
    ['PUT', '/purchase-orders/1'],
    ['POST', '/purchase-orders/1/receive'],
  ])('%s %s es solo para Dev y Encargado', async (method, path) => {
    const pedir = async (role: string) =>
      (await fetch(base + path, { method, headers: { 'x-role': role } })).status;

    expect(await pedir('DEV')).toBe(200);
    expect(await pedir('ENCARGADO')).toBe(200);
    expect(await pedir('BARBERO')).toBe(403);
  });
});
