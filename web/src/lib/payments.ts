"use client";

import { api } from "./api";
import type { PaymentOrder } from "./types";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
  }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the payment window. Check your connection."));
    document.body.appendChild(s);
  });
}

/**
 * Open the payment window for an order created by the API.
 * Resolves when the server has verified the payment.
 * With the local "fake" provider, the server simulator is used instead.
 */
export async function payOrder(
  order: PaymentOrder,
  prefill: { name?: string; phone?: string; description: string },
): Promise<PaymentOrder> {
  if (order.provider === "fake") {
    return api<PaymentOrder>(`/payments/${order.id}/simulate`, { method: "POST" });
  }
  await loadCheckout();
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount_paise,
      currency: order.currency,
      name: "Book My Event",
      description: prefill.description,
      prefill: { name: prefill.name, contact: prefill.phone },
      theme: { color: "#F2C14E" },
      modal: { ondismiss: () => reject(new Error("Payment window closed before paying.")) },
      handler: async (r: RazorpayResponse) => {
        try {
          resolve(await api<PaymentOrder>(`/payments/${order.id}/verify`, { method: "POST", body: r }));
        } catch (e) {
          reject(e);
        }
      },
    });
    rzp.on("payment.failed", () => reject(new Error("The payment failed. You can try again.")));
    rzp.open();
  });
}
