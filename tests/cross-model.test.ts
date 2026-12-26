import { expect, test } from "bun:test";
import { engagementInputSchema, sameModelId, validatorError } from "../src/shared/pentest";

const base = {
  name: "Staging app",
  targetUrl: "https://staging.example.com",
  authorization: { authorizedBy: "Jordan Lee", confirmed: true as const },
};

test("engagement input takes an optional validator model, off by default", () => {
  const plain = engagementInputSchema.parse(base);
  expect(plain.model).toBeNull();
  expect(plain.validationModel).toBeNull();
  const chosen = engagementInputSchema.parse({ ...base, validationModel: { provider: "anthropic", name: "claude-test" } });
  expect(chosen.validationModel).toEqual({ provider: "anthropic", name: "claude-test" });
  expect(() => engagementInputSchema.parse({ ...base, validationModel: { provider: "anthropic" } })).toThrow();
  expect(() => engagementInputSchema.parse({ ...base, validationModel: "claude-test" })).toThrow();
});

test("the adversarial disprover pass is on by default and can be turned off", () => {
  expect(engagementInputSchema.parse(base).disprove).toBe(true);
  expect(engagementInputSchema.parse({ ...base, disprove: false }).disprove).toBe(false);
  expect(() => engagementInputSchema.parse({ ...base, disprove: "yes" })).toThrow();
});

test("a validator is refused when it names the tester's own model through another provider", () => {
  expect(validatorError({ provider: "openai", name: "gpt-test" }, { provider: "anthropic", name: " GPT-TEST " })).toContain("different model");
  expect(validatorError({ provider: "openai", name: "gpt-test" }, { provider: "anthropic", name: "claude-test" })).toBeUndefined();
  // No tester chosen yet (the default is resolved at launch) or validator off: nothing to refuse here.
  expect(validatorError(null, { provider: "anthropic", name: "claude-test" })).toBeUndefined();
  expect(validatorError({ provider: "openai", name: "gpt-test" }, null)).toBeUndefined();
  expect(sameModelId({ provider: "a", name: "Model-X" }, { provider: "b", name: "model-x" })).toBe(true);
});
