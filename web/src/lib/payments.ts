"use client";
import { api, ApiError } from "./api";
import type { PaymentOrder } from "./types";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type CashfreeResult = { error?: { message?: string }; paymentDetails?: unknown; redirect?: boolean };

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
    Cashfree?: (opts: { mode: "sandbox" | "production" }) => {
      checkout: (opts: { paymentSessionId: string; redirectTarget?: "_modal" | "_self" | "_blank" }) => Promise<CashfreeResult>;
    };
  }
}

function loadScript(src: string, ready: () => boolean): Promise<void> {
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the payment window. Check your connection."));
    document.body.appendChild(s);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Ask the server whether a Cashfree payment went through. The server checks with Cashfree itself, so the
 * browser's word is never trusted. UPI can take a few seconds, so a pending answer is retried for ~30s.
 */
async function confirmCashfree(order: PaymentOrder, closedEarly: boolean): Promise<PaymentOrder> {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      return await api<PaymentOrder>(`/payments/${order.id}/verify`, { method: "POST", body: {} });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.code === "PAYMENT_PENDING") {
        await sleep(3000);
        continue;
      }
      if (e.code === "PAYMENT_NOT_COMPLETE") {
        throw new Error(closedEarly ? "Payment window closed before paying." : "The payment did not go through. You can try again.");
      }
      throw e;
    }
  }
  throw new Error("Your payment is still processing. We'll update this booking as soon as it's confirmed; you don't need to pay again.");
}

async function payWithCashfree(order: PaymentOrder): Promise<PaymentOrder> {
  if (!order.session_id) throw new Error("This payment could not be started. Please try again.");
  await loadScript("https://sdk.cashfree.com/js/v3/cashfree.js", () => Boolean(window.Cashfree));
  const cashfree = window.Cashfree!({ mode: order.mode === "production" ? "production" : "sandbox" });
  const result = await cashfree.checkout({ paymentSessionId: order.session_id, redirectTarget: "_modal" });
  // Whatever the modal reports, the server decides: a customer may have paid in a UPI app and then closed it.
  return confirmCashfree(order, Boolean(result?.error) && !result?.paymentDetails);
}

async function payWithRazorpay(order: PaymentOrder, prefill: { name?: string; phone?: string; description: string }) {
  await loadScript("https://checkout.razorpay.com/v1/checkout.js", () => Boolean(window.Razorpay));
  return new Promise<PaymentOrder>((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount_paise,
      currency: order.currency,
      name: "Prazio",
      description: prefill.description,
      prefill: { name: prefill.name, contact: prefill.phone },
      theme: { color: "#A23B2A" },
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

/**
 * Open the payment window for a payment created by the API and resolve once the server has confirmed it.
 * The provider comes from the server, so switching gateways needs no website change.
 * With the local "fake" provider, the server simulator is used instead.
 */
export async function payOrder(
  order: PaymentOrder,
  prefill: { name?: string; phone?: string; description: string },
): Promise<PaymentOrder> {
  if (order.provider === "fake") return api<PaymentOrder>(`/payments/${order.id}/simulate`, { method: "POST" });
  if (order.provider === "cashfree") return payWithCashfree(order);
  return payWithRazorpay(order, prefill);
}
