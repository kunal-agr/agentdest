import { z } from "zod";

export const traceMessageIdSchema = z.string().uuid("Invalid message id.");
