import { describe, it, expect } from "vitest";
import { craftingTotals, recipeText } from "./crafting";
import { ticket, report, totals } from "./domain";
import type { Order, OrderItem, Settings } from "./types";

const copper = {
  material_name: "Cobre",
  material_quantity: 20,
  part_name: "Cuerpo",
  part_quantity: 1,
};
const iron = {
  material_name: "Hierro",
  material_quantity: 20,
  part_name: "Cañón",
  part_quantity: 1,
};
const order = {
  id: "craft",
  number: 1,
  organization_name: "Families",
  business_date: "2026-12-22",
  occurred_at: null,
  payment: "black",
  status: "confirmed",
  subtotal: 21000,
  washing: 10500,
  washing_bps: 5000,
  total: 31500,
} as Order;
const items = [
  {
    ...copper,
    order_id: "craft",
    product_name: "SB Puissance",
    product_id: "p",
    quantity: 3,
    unit_price: 7000,
  },
] as OrderItem[];
const settings = {
  system_name: "UMBRA",
  report_heading: "VENTAS",
  report_compact: true,
  ticket_footer: "",
} as Settings;

describe("crafting requirements", () => {
  it("multiplies and combines shared materials and parts exactly", () => {
    expect(
      craftingTotals([
        { ...copper, quantity: 3 },
        { ...copper, material_quantity: 22, quantity: 2 },
        { ...iron, quantity: 1 },
      ]),
    ).toEqual([
      { kind: "material", name: "Cobre", quantity: 104 },
      { kind: "material", name: "Hierro", quantity: 20 },
      { kind: "part", name: "Cañón", quantity: 1 },
      { kind: "part", name: "Cuerpo", quantity: 5 },
    ]);
  });
  it("keeps legacy sales and magazines free of invented requirements", () => {
    expect(craftingTotals([{ quantity: 2 }])).toEqual([]);
    expect(recipeText({})).toBe("");
  });
  it("washing only applies to cash and never changes material quantities", () => {
    expect(totals(items, "black", 5000)).toEqual({
      subtotal: 21000,
      washing: 10500,
      total: 31500,
    });
    for (const compact of [false, true]) {
      const text = ticket(order, items, settings, compact);
      expect(text).toContain("60 × Cobre");
      expect(text).toContain("3 × Cuerpo");
      expect(text).toContain("LAVADO (50%)");
    }
  });
  it("daily material totals exclude cancelled and pending orders", () => {
    const cancelled = { ...order, id: "cancel", status: "cancelled" as const };
    const pending = { ...order, id: "pending", status: "pending" as const };
    const result = report(
      order.business_date,
      [order, cancelled, pending],
      [
        ...items,
        { ...items[0], order_id: "cancel", quantity: 10 },
        { ...items[0], order_id: "pending", quantity: 5 },
      ],
      [],
      [],
      settings,
    );
    expect(result.total).toBe(31500);
    expect(result.text).toContain(
      "MATERIALES Y PARTES DEL DÍA: 60 × Cobre, 3 × Cuerpo",
    );
  });
  it("rejects fractional quantities", () =>
    expect(() => craftingTotals([{ ...copper, quantity: 1.5 }])).toThrow());
});
