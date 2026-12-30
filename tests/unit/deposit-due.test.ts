import { describe, it, expect } from "vitest";
import { depositDue } from "@/lib/deposit-due";

const m = (date: string, direction: "in" | "out", amountCents: number, sourceType = "offering_line") => ({ account: "cash", direction, amountCents, date, sourceType });

describe("dépôt bancaire du mois", () => {
  const movs = [m("2027-01-03T10:00:00Z", "in", 50000), m("2027-01-24T10:00:00Z", "in", 30000), m("2027-02-07T10:00:00Z", "in", 20000)];
  it("pas d'alerte avant le jour limite", () => {
    expect(depositDue(movs, 10, new Date("2027-02-05T08:00:00Z"))).toMatchObject({ remaining: 80000, late: false });
  });
  it("alerte au 10 si le mois précédent n'est pas déposé", () => {
    expect(depositDue(movs, 10, new Date("2027-02-10T08:00:00Z"))).toMatchObject({ remaining: 80000, late: true, monthLabel: "janvier 2027" });
  });
  it("plus d'alerte une fois le dépôt fait, même si de l'argent du mois en cours reste en caisse", () => {
    const done = [...movs, m("2027-02-08T10:00:00Z", "out", 80000, "deposit")];
    expect(depositDue(done, 10, new Date("2027-02-12T08:00:00Z"))).toMatchObject({ remaining: 0, late: false });
  });
});
