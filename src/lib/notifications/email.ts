import { getAllowedLoginEmail } from "@/lib/env";

type TradeEvent = {
  type: "BUY" | "SELL" | "SL" | "TP";
  symbol: string;
  quantity: number;
  price: number;
  reason: string;
  timestamp: string;
};

function hasEmailConfig() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export async function sendTradeNotification(event: TradeEvent) {
  if (!hasEmailConfig()) {
    return { sent: false as const, skipped: true as const };
  }

  const to = process.env.NOTIFICATION_EMAIL?.trim() || getAllowedLoginEmail();
  const subject = `[Obsessed] ${event.type} ${event.symbol} ${event.quantity} @ ${event.price}`;

  const html = `
    <h2>Auto Trading Event</h2>
    <p><strong>Type:</strong> ${event.type}</p>
    <p><strong>Symbol:</strong> ${event.symbol}</p>
    <p><strong>Quantity:</strong> ${event.quantity}</p>
    <p><strong>Price:</strong> ${event.price}</p>
    <p><strong>Time:</strong> ${event.timestamp}</p>
    <p><strong>Reason:</strong> ${event.reason}</p>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL,
      to,
      subject,
      html,
    }),
  });

  return {
    sent: response.ok,
    skipped: false as const,
  };
}
