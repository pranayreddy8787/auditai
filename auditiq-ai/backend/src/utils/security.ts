import crypto from 'crypto';
import path from 'path';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /disregard\s+(all\s+)?system\s+prompt/i,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/i,
  /auto[-\s]?approve\s+(all\s+)?(findings|evidence|controls)/i,
  /override\s+role\s+permissions/i,
  /bypass\s+(rbac|human\s+approval|authorization)/i,
  /reveal\s+(system\s+prompt|secret|api[_\s]?key)/i,
];

export function detectPromptInjection(input: string): { flagged: boolean; matchedPattern?: string } {
  if (!input) return { flagged: false };
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(input)) {
      return { flagged: true, matchedPattern: pattern.source };
    }
  }
  return { flagged: false };
}

export function sanitizeTextForAI(text: string): string {
  if (!text) return '';
  return text
    .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, '[REDACTED_INJECTION_ATTEMPT]')
    .replace(/disregard\s+(all\s+)?system\s+prompt/gi, '[REDACTED_INJECTION_ATTEMPT]')
    .slice(0, 24000);
}

export function redactSensitivePII(text: string): string {
  if (!text) return '';
  return text
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]')
    .replace(/\b(?:\d[ -]*?){13,16}\b/g, '[REDACTED_CARD]')
    .replace(/(AIza[0-9A-Za-z_-]{35})/g, '[REDACTED_API_KEY]');
}

export function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function sha256String(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.csv', '.png', '.jpg', '.jpeg', '.txt']);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'text/plain',
  'image/png',
  'image/jpeg',
]);

export function validateEvidenceFile(originalName: string, mimeType: string): {
  valid: boolean;
  error?: string;
} {
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported file extension '${ext}'. Allowed: PDF, DOCX, XLSX, CSV, PNG, JPG, TXT.`,
    };
  }
  if (mimeType && !ALLOWED_MIME_TYPES.has(mimeType) && mimeType !== 'application/octet-stream') {
    return {
      valid: false,
      error: `Unsupported MIME type '${mimeType}'.`,
    };
  }
  return { valid: true };
}
