"use server";

import { redirect } from "next/navigation";
import { createDb } from "@/db";
import {
  createBooking,
  type CreateBookingResult,
} from "@/lib/create-booking";
import type { CheckoutInput } from "@/lib/checkout";

export async function submitBooking(
  input: CheckoutInput,
): Promise<CreateBookingResult> {
  const res = await createBooking(createDb(), input);
  if (res.ok) redirect(`/book/confirm/${res.bookingId}`);
  return res;
}
