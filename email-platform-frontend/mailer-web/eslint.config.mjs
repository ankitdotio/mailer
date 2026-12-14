import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      // Accessibility: all recommended jsx-a11y rules (Next enables only a few).
      ...jsxA11y.flatConfigs.recommended.rules,
      // autoFocus is only used on the first field of a dialog or the MFA code step (custom components).
      "jsx-a11y/no-autofocus": ["error", { ignoreNonDOM: true }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      // React Compiler advisories. Reported, not hidden: tracked as tech debt in docs/ENGINEERING.md.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
    },
  },
  { ignores: ["packages/**", ".next/**", "out/**", "node_modules/**", "next-env.d.ts", "*.config.mjs"] },
];

export default config;
