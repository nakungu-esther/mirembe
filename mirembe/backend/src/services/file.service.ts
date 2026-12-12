import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { StoredFilePurpose } from '@prisma/client';
import { prisma, type Db } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import type { CboPermission } from './permissions.js';
import { audit } from './audit.service.js';
import { flagDuplicateDocument } from './trust.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';

/** Accepted document types, recognised from the file's own bytes, never from its name or the client's claim. */
const TYPES = {
  pdf: { mime: 'application/pdf', ext: ['.pdf'] },
  jpg: { mime: 'image/jpeg', ext: ['.jpg', '.jpeg'] },
  png: { mime: 'image/png', ext: ['.png'] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: ['.docx'] },
} as const;
type Kind = keyof typeof TYPES;

export const ALLOWED_UPLOADS = 'PDF, JPG, PNG or DOCX';

function detect(buf: Buffer): Kind | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  // DOCX is a ZIP archive whose entries include word/document.xml (entry names are stored uncompressed).
  if (buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) && buf.includes('word/document.xml', 0, 'latin1')) return 'docx';
  return null;
}

/** Strips any path and control characters from a client-supplied file name; used for display only. */
export function cleanName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').trim().slice(0, 150);
  return cleaned || 'document';
}

const uploadRoot = () => path.resolve(env.UPLOAD_DIR);

/** Which organisations upload which documents, and, for CBO staff, the permission each needs. */
const CBO_PURPOSE: Partial<Record<StoredFilePurpose, CboPermission>> = {
  VERIFICATION_EVIDENCE: 'PROFILE_MANAGE', DIRECT_REFERRAL: 'CASES_MANAGE', SUPPORT_REQUEST: 'CASES_MANAGE', CASE_OUTCOME: 'CASES_MANAGE', NEEDS_ASSESSMENT: 'NEEDS_MANAGE', SERVICE: 'SERVICES_MANAGE',
  MEMBERSHIP: 'MEMBERSHIP_MANAGE', ORGANISATION_DOCUMENT: 'PROFILE_MANAGE', COMPLIANCE: 'COMPLIANCE_MANAGE',
};
const PROVIDER_PURPOSES: StoredFilePurpose[] = ['INTERVENTION_EVIDENCE', 'SERVICE', 'ORGANISATION_DOCUMENT', 'VERIFICATION_EVIDENCE'];

function assertMayUpload(purpose: StoredFilePurpose, user: OrgUser) {
  if (user.role === 'CBO') {
    const needed = CBO_PURPOSE[purpose];
    if (!needed) throw badRequest('CBOs cannot upload this kind of document');
    if (!user.permissions.includes(needed)) throw forbidden('Your role in this organisation does not allow this');
  } else if (!PROVIDER_PURPOSES.includes(purpose)) {
    throw badRequest('Your organisation cannot upload this kind of document');
  }
}

export async function saveUpload(
  input: { body: unknown; name: string; purpose: StoredFilePurpose; label?: string },
  user: OrgUser,
  ip?: string,
) {
  assertMayUpload(input.purpose, user);
  if (!Buffer.isBuffer(input.body) || input.body.length === 0) throw badRequest(`Choose a ${ALLOWED_UPLOADS} file to upload`);
  const buf = input.body;
  if (buf.length > env.UPLOAD_MAX_BYTES) throw badRequest('Files can be at most 10 MB');
  const kind = detect(buf);
  if (kind === 'docx' && input.purpose === 'VERIFICATION_EVIDENCE') throw badRequest('Upload a PDF, JPG or PNG for verification.');
  if (!kind) throw badRequest(`Only ${ALLOWED_UPLOADS} files can be uploaded`);
  const name = cleanName(input.name);
  if (!(TYPES[kind].ext as readonly string[]).includes(path.extname(name).toLowerCase())) {
    throw badRequest(`The file's name does not match its contents (expected ${TYPES[kind].ext.join(' or ')})`);
  }

  // The stored name is random: nothing the client sends ends up in a path.
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const storageKey = `${crypto.randomUUID()}${TYPES[kind].ext[0]}`;
  await fs.mkdir(uploadRoot(), { recursive: true });
  const target = path.join(uploadRoot(), storageKey);
  await fs.writeFile(target, buf, { flag: 'wx' });
  try {
    const file = await prisma.storedFile.create({
      data: {
        organizationId: user.organizationId, uploadedById: user.id, purpose: input.purpose, label: input.label,
        originalName: name, mimeType: TYPES[kind].mime, sizeBytes: buf.length, storageKey,
        sha256,
      },
      select: fileSelect,
    });
    await audit(prisma, { actorId: user.id, action: 'file.uploaded', entityType: 'StoredFile', entityId: file.id, ipAddress: ip, metadata: { purpose: input.purpose, sizeBytes: buf.length } });
    if (input.purpose === 'VERIFICATION_EVIDENCE') await flagDuplicateDocument({ id: file.id, organizationId: user.organizationId, sha256 });
    return file;
  } catch (err) {
    await fs.rm(target, { force: true });
    throw err;
  }
}

export const fileSelect = { id: true, purpose: true, label: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } as const;

/**
 * Checks that every id is a file the organisation uploaded for this purpose. Used whenever a record
 * links documents, so an organisation can never attach (and so expose) another organisation's file.
 */
export async function assertOwnFiles(db: Db, organizationId: string, ids: string[] | undefined, purpose: StoredFilePurpose) {
  const unique = [...new Set(ids ?? [])];
  if (unique.length === 0) return [];
  const found = await db.storedFile.findMany({ where: { id: { in: unique }, organizationId, purpose, deletedAt: null }, select: { id: true } });
  if (found.length !== unique.length) throw badRequest('One or more documents were not found. Upload them again.', { documentIds: unique.filter((id) => !found.some((f) => f.id === id)) });
  return unique;
}

/** Limited automatic extraction. Only comparison flags are retained, never the document text. */
export async function verificationTextSignals(organizationId: string, fileId: string, expected: Record<string, string | undefined>) {
  const file = await prisma.storedFile.findFirst({ where: { id: fileId, organizationId, purpose: 'VERIFICATION_EVIDENCE', deletedAt: null } });
  if (!file) throw notFound('Verification file');
  if (file.mimeType !== 'application/pdf' || file.sizeBytes > 2_000_000) return { status: 'MANUAL_READING_REQUIRED' };
  try {
    const { getDocumentProxy, extractText } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(await fs.readFile(path.join(uploadRoot(), path.basename(file.storageKey)))));
    try {
      if (pdf.numPages > 6) return { status: 'MANUAL_READING_REQUIRED' };
      const { text } = await extractText(pdf, { mergePages: true });
      const normal = (str: string) => str.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const content = normal(text);
      if (content.length < 16) return { status: 'MANUAL_READING_REQUIRED' };
      return { status: 'TEXT_SCREENED', fields: Object.fromEntries(Object.entries(expected).flatMap(([key, value]) =>
        value ? [[key, content.includes(normal(value)) ? 'PRESENT' : 'NOT_LOCATED']] : [])) };
    } finally { await pdf.cleanup(); }
  } catch { return { status: 'MANUAL_READING_REQUIRED' }; }
}

/** File details for display next to a record. */
export async function describeFiles(db: Db, ids: string[]) {
  if (ids.length === 0) return [];
  return db.storedFile.findMany({ where: { id: { in: ids }, deletedAt: null }, select: fileSelect, orderBy: { createdAt: 'asc' } });
}

/**
 * Who may download a file: the organisation that uploaded it (membership documents only to staff who
 * may see membership records), administrators, the CBO a piece of intervention evidence was provided
 * for, and the organisations a support request's documents were referred to.
 */
async function canRead(file: { id: string; organizationId: string; purpose: StoredFilePurpose }, user: AuthUser) {
  if (user.role === 'ADMIN') return true;
  if (file.purpose === 'VERIFICATION_EVIDENCE') return file.organizationId === user.organizationId && (user.role !== 'CBO' || user.permissions.includes('PROFILE_MANAGE'));
  if (!user.organizationId || user.organizationStatus !== 'VERIFIED') return false;
  if (file.organizationId === user.organizationId) {
    return file.purpose !== 'MEMBERSHIP' || user.permissions.includes('MEMBERSHIP_VIEW');
  }
  if (file.purpose === 'INTERVENTION_EVIDENCE' && user.role === 'CBO') {
    return !!(await prisma.intervention.findFirst({
      where: { evidenceFileIds: { has: file.id }, referral: { supportRequest: { cboId: user.organizationId } } },
      select: { id: true },
    }));
  }
  if (file.purpose === 'DIRECT_REFERRAL' && user.role === 'NGO') {
    return !!(await prisma.referral.findFirst({
      where: { origin: 'DIRECT_REFERRAL', ngoId: user.organizationId, cboId: file.organizationId,
        consentedAt: { not: null }, documentIds: { has: file.id }, status: { not: 'CANCELLED' } },
      select: { id: true },
    }));
  }
  if (file.purpose === 'SUPPORT_REQUEST' && user.role !== 'CBO') {
    return !!(await prisma.referral.findFirst({
      where: { ngoId: user.organizationId, status: { not: 'CANCELLED' }, supportRequest: { documentIds: { has: file.id } } },
      select: { id: true },
    }));
  }
  return false;
}

export async function openFile(id: string, user: AuthUser, ip?: string) {
  const file = await prisma.storedFile.findFirst({ where: { id, deletedAt: null } });
  // A file the caller may not read does not exist for them.
  if (!file || !(await canRead(file, user))) throw notFound('Document');
  const fullPath = path.join(uploadRoot(), path.basename(file.storageKey));
  try {
    await fs.access(fullPath);
  } catch {
    throw notFound('Document');
  }
  await audit(prisma, { actorId: user.id, action: 'file.downloaded', entityType: 'StoredFile', entityId: id, ipAddress: ip });
  return { file, fullPath };
}

export async function listOwnFiles(user: OrgUser, purpose?: StoredFilePurpose) {
  return prisma.storedFile.findMany({
    where: { organizationId: user.organizationId, deletedAt: null, ...(purpose && { purpose }) },
    select: { ...fileSelect, uploadedBy: { select: { id: true, fullName: true } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}

/** Organisation documents can be removed by the organisation; the file is kept on disk for the audit trail. */
export async function removeOwnFile(id: string, user: OrgUser, ip?: string) {
  const file = await prisma.storedFile.findFirst({ where: { id, organizationId: user.organizationId, deletedAt: null } });
  if (!file) throw notFound('Document');
  if (file.purpose !== 'ORGANISATION_DOCUMENT') throw badRequest('Only organisation profile documents can be removed here');
  await prisma.storedFile.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(prisma, { actorId: user.id, action: 'file.removed', entityType: 'StoredFile', entityId: id, ipAddress: ip });
}
