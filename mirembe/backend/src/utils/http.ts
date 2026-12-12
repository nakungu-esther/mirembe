import type { Request, Response } from 'express';
import type { PageMeta } from './pagination.js';

/** Success responses: { data } or, for lists, { data, meta }. */
export const ok = <T>(res: Response, data: T, status = 200) => res.status(status).json({ data });
export const created = <T>(res: Response, data: T) => ok(res, data, 201);
export const paged = <T>(res: Response, result: { items: T[]; meta: PageMeta }) => res.json({ data: result.items, meta: result.meta });

export const ipOf = (req: Request) => req.ip;
