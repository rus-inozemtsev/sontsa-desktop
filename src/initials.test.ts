/**
 * @see https://bun.sh/docs/test/writing
 */
import { expect, test } from "bun:test";
import { getInitials } from "./initials";

test("takes the first letters of two words", () => {
  expect(getInitials(" ada  king lovelace ")).toBe("AK");
  expect(getInitials("янка")).toBe("Я");
  expect(getInitials("a@b.test")).toBe("A");
  expect(getInitials("")).toBe("");
});
