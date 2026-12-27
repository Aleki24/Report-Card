import 'server-only';
import { createHash } from 'node:crypto';
export const ownerTag = (id: string) => createHash('sha256').update(id).digest('hex');
