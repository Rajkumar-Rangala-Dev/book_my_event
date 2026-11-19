import { z } from "zod";

/** Validation for client forms. The API validates again; these give instant, friendly feedback. */

const indianPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => /^(\+91)?[6-9]\d{9}$/.test(v), "Enter a 10-digit Indian mobile number");

export const eventSchema = z.object({
  package: z.string().min(1, "Choose a package"),
  event_type: z.string().min(1, "Choose the type of event"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the event date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time"),
  venue_name: z.string().trim().min(2, "Enter the venue name").max(150),
  venue_address: z.string().trim().min(5, "Enter the venue address").max(500),
  venue_district: z.string().min(1, "Choose the district"),
  lat: z.number(),
  lng: z.number(),
});
export type EventForm = z.infer<typeof eventSchema>;

export const detailsSchema = z.object({
  local_contact_name: z.string().trim().min(2, "Enter the name of the person on site").max(120),
  local_contact_phone: indianPhone,
  audience_size: z.string().regex(/^\d*$/, "Use numbers only").optional(),
  notes: z.string().max(4000, "Please keep this under 4000 characters").optional(),
});
export type DetailsForm = z.input<typeof detailsSchema>;

export const phoneSchema = z.object({
  phone: indianPhone,
  full_name: z.string().trim().max(120).optional(),
});
export type PhoneForm = z.input<typeof phoneSchema>;

/** Checkout: one event for every artist in the cart (packages are chosen per artist). */
export const orderEventSchema = eventSchema.omit({ package: true });
export type OrderEventForm = z.infer<typeof orderEventSchema>;
