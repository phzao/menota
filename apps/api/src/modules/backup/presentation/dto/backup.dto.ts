import { z } from 'zod';

import { NUMBERING_DECISION } from '@shared/settings/store/restore.repository';

const MAX_PASSWORD = 1024;

export const backupExportSchema = z.strictObject({
  password: z.string().min(1).max(MAX_PASSWORD),
});

export type BackupExportRequest = z.infer<typeof backupExportSchema>;

export const backupPasswordHeaderSchema = z
  .string()
  .min(1)
  .max(MAX_PASSWORD * 2)
  .transform((value, context) => {
    const decoded = Buffer.from(value, 'base64url').toString('utf8');
    if (!decoded) {
      context.addIssue({
        code: 'custom',
        message: 'Invalid backup password header',
      });
      return z.NEVER;
    }
    return decoded;
  });

export const numberingSchema = z.strictObject({
  decision: z.enum([
    NUMBERING_DECISION.NEW_SERIES,
    NUMBERING_DECISION.CONTINUE_SERIES,
  ]),
  series: z.string().trim().max(5).optional(),
  confirm: z.literal(true),
});

export type NumberingDecisionRequest = z.infer<typeof numberingSchema>;
