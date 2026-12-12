import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const maxBytes = 2 * 1024 * 1024;
const maxSide = 256;
const maxBase64Length = Math.ceil(maxBytes / 3) * 4;
export const avatarBodyLimit = maxBase64Length + 1024;

const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');

export async function encodeAvatar(base64) {
  if (typeof base64 !== 'string' || !base64 || base64.length > maxBase64Length) return null;
  const bytes = Buffer.from(base64, 'base64');
  if (
    bytes.length > maxBytes ||
    bytes.toString('base64') !== base64 ||
    !bytes.subarray(0, pngSignature.length).equals(pngSignature)
  )
    return null;

  try {
    const image = sharp(bytes, { limitInputPixels: maxSide * maxSide });
    const { width, height } = await image.metadata();
    if (width !== maxSide || height !== maxSide) return null;
    return await image.webp({ quality: 85 }).toBuffer();
  } catch {
    return null;
  }
}

const fileVersion = (stat) => `${stat.mtimeNs}-${stat.ino}-${stat.size}`;

export function avatarStorage(directory) {
  const pathFor = (id) =>
    directory && /^[a-zA-Z0-9_-]+$/.test(id) ? resolve(directory, `${id}.webp`) : null;
  return {
    version(id) {
      const path = pathFor(id);
      const stat = path && statSync(path, { bigint: true, throwIfNoEntry: false });
      return stat?.isFile() ? fileVersion(stat) : null;
    },
    read(id) {
      const path = pathFor(id);
      if (!path) return null;
      let file;
      try {
        file = openSync(path, 'r');
        const stat = fstatSync(file, { bigint: true });
        return stat.isFile() ? { bytes: readFileSync(file), version: fileVersion(stat) } : null;
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      } finally {
        if (file !== undefined) closeSync(file);
      }
    },
    replace(id, bytes) {
      const path = pathFor(id);
      if (!path) return false;
      mkdirSync(directory, { recursive: true });
      const temporaryPath = resolve(directory, `.${id}.${randomUUID()}.tmp`);
      const file = openSync(temporaryPath, 'wx', 0o600);
      try {
        try {
          writeFileSync(file, bytes);
        } finally {
          closeSync(file);
        }
        renameSync(temporaryPath, path);
      } catch (error) {
        rmSync(temporaryPath, { force: true });
        throw error;
      }
      return true;
    },
  };
}
