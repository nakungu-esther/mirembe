import { z } from 'zod';

export const caseQuestion = z.enum(['OUTSTANDING', 'PENDING_RESPONSES', 'INCOMPLETE_INTERVENTIONS', 'ALTERNATIVES', 'FOLLOW_UPS']);

export const recommendationReviewBody = z.object({
  selected: z.boolean().optional(),
  feedback: z.enum(['HELPFUL', 'NOT_HELPFUL', 'OVERRIDDEN']).optional(),
  feedbackNote: z.string().trim().min(1).max(500).optional(),
}).refine((value) => value.selected !== undefined || value.feedback !== undefined, { message: 'Record a selection or feedback' });

export const summaryCorrectionBody = z.object({
  correctedText: z.string().trim().min(1).max(4000),
});

export const taskUpdateBody = z.object({
  status: z.enum(['DONE', 'CANCELLED']),
});
