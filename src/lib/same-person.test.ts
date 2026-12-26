import { expect, it } from "vitest";
import { likelySame } from "./same-person";

const list = ["Br. Jawad", "Samir", "Umar Farooq", "Umar Haddad", "Imam Yusuf Ali"].map((full_name) => ({ full_name }));
const guess = (name: string) => likelySame(name, list)?.full_name ?? null;

it("finds the same name written another way", () => {
  expect(guess("Abdeljawwad Karimi")).toBe("Br. Jawad");
  expect(guess("samir")).toBe("Samir");
  expect(guess("Umar Haddad")).toBe("Umar Haddad");
});
it("suggests nobody when two fit, or none", () => {
  expect(guess("Umar")).toBeNull();
  expect(guess("Imam Bilal")).toBeNull();
  expect(guess("")).toBeNull();
});
