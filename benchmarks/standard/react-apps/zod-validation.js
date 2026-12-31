import { z } from "zod";

const AddressSchema = z.object({
  street: z.string().min(3).max(120),
  city: z.string().min(2).max(60),
  postalCode: z.string().regex(/^[A-Z0-9 -]{4,12}$/i),
  country: z.enum(["US", "CA", "GB", "DE", "FR", "JP", "AU", "BR"]),
});

const LineItemSchema = z.object({
  sku: z.string().min(4).max(32),
  name: z.string().min(1).max(80),
  quantity: z.number().int().min(1).max(999),
  unitPriceCents: z.number().int().nonnegative(),
  discountPct: z.number().min(0).max(80).default(0),
});

const PaymentSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("card"),
    last4: z.string().length(4),
    brand: z.enum(["visa", "mastercard", "amex"]),
  }),
  z.object({
    method: z.literal("invoice"),
    poNumber: z.string().min(3),
    netDays: z.number().int().min(15).max(90),
  }),
]);

const OrderPayloadSchema = z
  .object({
    orderId: z.string().min(6),
    createdAt: z.string().datetime(),
    currency: z.enum(["USD", "EUR", "GBP", "JPY"]),
    customer: z.object({
      id: z.string().min(4),
      email: z.string().email().transform((e) => e.toLowerCase()),
      tier: z.enum(["free", "pro", "enterprise"]),
      tags: z.array(z.string().min(1)).max(8).default([]),
    }),
    shipping: AddressSchema,
    payment: PaymentSchema,
    items: z.array(LineItemSchema).min(1).max(20),
    notes: z.string().max(300).optional(),
  })
  .transform((order) => {
    let subtotal = 0;
    for (let i = 0; i < order.items.length; i++) {
      const it = order.items[i];
      subtotal += Math.round(it.quantity * it.unitPriceCents * (1 - it.discountPct / 100));
    }
    return { ...order, subtotalCents: subtotal };
  });

const COUNTRIES = ["US", "CA", "GB", "DE", "FR", "JP", "AU", "BR"];
const CURRENCIES = ["USD", "EUR", "GBP", "JPY"];
const TIERS = ["free", "pro", "enterprise"];
const BRANDS = ["visa", "mastercard", "amex"];

function buildPayloads(count = 5000) {
  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    const isInvalid = i % 20 === 19; // 5% invalid payloads to exercise error path
    const itemCount = 1 + (i % 4);
    const items = new Array(itemCount);
    for (let j = 0; j < itemCount; j++) {
      items[j] = {
        sku: `SKU-${1000 + ((i + j * 13) % 8999)}`,
        name: `Component Item ${j + 1}`,
        quantity: 1 + ((i + j) % 5),
        unitPriceCents: 1500 + ((i * 7 + j * 31) % 25000),
        discountPct: (i + j) % 3 === 0 ? 10 : 0,
      };
    }

    out[i] = {
      orderId: `ord_${100000 + i}`,
      createdAt: `2026-03-${String(1 + (i % 28)).padStart(2, "0")}T12:${String(i % 60).padStart(2, "0")}:00Z`,
      currency: CURRENCIES[i % CURRENCIES.length],
      customer: {
        id: `usr_${1000 + (i % 500)}`,
        email: isInvalid ? "not-an-email" : `User.${i}@Company.example.com`,
        tier: TIERS[i % TIERS.length],
        tags: i % 2 === 0 ? ["vip", "repeat"] : ["web"],
      },
      shipping: {
        street: `${100 + (i % 900)} Market Street`,
        city: "San Francisco",
        postalCode: `941${String(i % 100).padStart(2, "0")}`,
        country: COUNTRIES[i % COUNTRIES.length],
      },
      payment:
        i % 2 === 0
          ? { method: "card", last4: String(1000 + (i % 9000)), brand: BRANDS[i % BRANDS.length] }
          : { method: "invoice", poNumber: `PO-${5000 + i}`, netDays: 30 },
      items,
      notes: i % 4 === 0 ? "Deliver to loading dock B" : undefined,
    };
  }
  return out;
}

const PAYLOADS = buildPayloads(5000);

export function runIteration() {
  let validCount = 0;
  let invalidCount = 0;
  let totalCents = 0;

  for (let i = 0; i < PAYLOADS.length; i++) {
    const res = OrderPayloadSchema.safeParse(PAYLOADS[i]);
    if (res.success) {
      validCount++;
      totalCents += res.data.subtotalCents;
    } else {
      invalidCount += res.error.issues.length;
    }
  }

  return validCount * 1000 + invalidCount + (totalCents % 997);
}

export function validate(result) {
  // 4750 valid * 1000 = 4,750,000 + 250 invalid issues + checksum
  if (typeof result !== "number" || result < 4_750_250 || result > 4_752_000) {
    throw new Error("Unexpected Zod validation checksum: " + result);
  }
}
