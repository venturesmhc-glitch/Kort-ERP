import type { Request, Response } from 'express';
import { createItemSchema, updateItemSchema } from './catalogs.schema.js';
import * as catalogsService from './catalogs.service.js';

export async function listItemsHandler(req: Request, res: Response) {
  const includeInactive = req.query.includeInactive === 'true';
  const items = await catalogsService.listItems(req.params.key, includeInactive);
  res.json(items);
}

export async function listPublicItemsHandler(req: Request, res: Response) {
  const items = await catalogsService.listPublicItems(req.params.key);
  res.json(items);
}

export async function createItemHandler(req: Request, res: Response) {
  const input = createItemSchema.parse(req.body);
  const item = await catalogsService.createItem(req.params.key, input);
  res.status(201).json(item);
}

export async function updateItemHandler(req: Request, res: Response) {
  const input = updateItemSchema.parse(req.body);
  const item = await catalogsService.updateItem(req.params.key, req.params.itemId, input);
  res.json(item);
}

export async function deleteItemHandler(req: Request, res: Response) {
  await catalogsService.deleteItem(req.params.key, req.params.itemId);
  res.status(204).send();
}
