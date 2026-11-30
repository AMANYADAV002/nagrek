import { z } from "zod";

/**
 * The visit SQL rejects a fix wider than 100 m (`weak_gps`).
 * The same bound is applied here so a coarse or spoofed accuracy fails before the database call.
 * Coordinates still come from the phone, so a forged fix inside this bound remains possible.
 */
export const gpsFixSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().positive().max(100),
  at: z.number().int().positive(),
});

export type GpsFix = z.infer<typeof gpsFixSchema>;
