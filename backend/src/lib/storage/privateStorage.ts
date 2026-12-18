import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { StorageClient } from '@supabase/storage-js';
import sharp from 'sharp';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { getTenantId } from '../tenantContext.js';
import { extensionFor, optimizeImage } from './storageService.js';

// Almacenamiento PRIVADO para fotos de clientes y consentimientos firmados.
// A diferencia de storageService (imagenes de articulos, publicas a proposito),
// aca NO existe URL publica: los archivos se leen por el backend y solo se
// sirven por endpoints con sesion que primero verifican permisos y negocio.
//  - Local: carpeta private-uploads/, FUERA de uploads/ (que app.ts sirve como
//    estatico publico).
//  - Supabase: un bucket aparte que debe estar configurado como privado.
export interface PrivateStorage {
  put(file: { buffer: Buffer; mimeType: string }, folder: 'photos' | 'consents'): Promise<string>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const PRIVATE_DIR = path.resolve(process.cwd(), 'private-uploads');

function newKey(folder: string, mimeType: string): string {
  return `${getTenantId()}/${folder}/${randomUUID()}${extensionFor(mimeType) || (mimeType === 'application/pdf' ? '.pdf' : '')}`;
}

// La key sale siempre de la base (nunca de input del cliente), pero se valida
// igual para que un dato corrupto no pueda escapar de la carpeta.
function safeLocalPath(key: string): string {
  const resolved = path.resolve(PRIVATE_DIR, key);
  if (!resolved.startsWith(PRIVATE_DIR + path.sep)) {
    throw new Error('Ruta de archivo invalida');
  }
  return resolved;
}

// El mimetype lo declara el cliente: se verifica que el contenido sea de verdad
// un PDF o una imagen decodificable antes de guardarlo.
async function prepare(file: { buffer: Buffer; mimeType: string }) {
  if (file.mimeType === 'application/pdf') {
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new AppError('El archivo no es un PDF valido');
    }
    return file;
  }
  try {
    await sharp(file.buffer).metadata();
  } catch {
    throw new AppError('El archivo no es una imagen valida');
  }
  const optimized = await optimizeImage({ ...file, originalName: '' });
  return { buffer: optimized.buffer, mimeType: file.mimeType };
}

class LocalPrivateStorage implements PrivateStorage {
  async put(file: { buffer: Buffer; mimeType: string }, folder: 'photos' | 'consents') {
    const prepared = await prepare(file);
    const key = newKey(folder, prepared.mimeType);
    const target = safeLocalPath(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, prepared.buffer);
    return key;
  }

  async get(key: string) {
    return readFile(safeLocalPath(key));
  }

  async remove(key: string) {
    const target = safeLocalPath(key);
    if (existsSync(target)) await unlink(target);
  }
}

class SupabasePrivateStorage implements PrivateStorage {
  private client = new StorageClient(`${env.supabaseUrl}/storage/v1`, {
    apikey: env.supabaseServiceRoleKey!,
    Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
  });
  private bucket = env.supabasePrivateBucket;

  async put(file: { buffer: Buffer; mimeType: string }, folder: 'photos' | 'consents') {
    const prepared = await prepare(file);
    const key = newKey(folder, prepared.mimeType);
    const { error } = await this.client.from(this.bucket).upload(key, prepared.buffer, {
      contentType: prepared.mimeType,
      upsert: false,
    });
    if (error) {
      throw new Error(`No se pudo guardar el archivo privado: ${error.message}`);
    }
    return key;
  }

  async get(key: string) {
    const { data, error } = await this.client.from(this.bucket).download(key);
    if (error || !data) {
      throw new Error(`No se pudo leer el archivo privado: ${error?.message ?? 'vacio'}`);
    }
    return Buffer.from(await data.arrayBuffer());
  }

  async remove(key: string) {
    await this.client.from(this.bucket).remove([key]);
  }
}

export const privateStorage: PrivateStorage =
  env.supabaseUrl && env.supabaseServiceRoleKey ? new SupabasePrivateStorage() : new LocalPrivateStorage();
