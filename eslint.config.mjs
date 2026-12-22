import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", "drizzle/**"]),
  {
    files: ["src/app/api/**/*.ts"],
    ignores: ["src/app/api/health/route.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/repositories", "@/repositories/*", "@/db", "@/db/*"],
              message: "Route handlers must call services, never repositories or db directly.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/services",
                "@/services/*",
                "@/repositories",
                "@/repositories/*",
                "@/db",
                "@/db/*",
                "@/agent",
                "@/agent/*",
              ],
              message: "Components must call /api/* routes, never server layers directly.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/agent/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/repositories", "@/repositories/*", "@/db", "@/db/*"],
              message: "Agent code must call services, never repositories or db directly.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/services/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/agent", "@/agent/*", "@/app", "@/app/*", "@/components", "@/components/*"],
              message: "Services must not depend on agent, app, or components layers.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/repositories/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/services", "@/services/*", "@/agent", "@/agent/*", "@/app", "@/app/*"],
              message: "Repositories must not depend on services, agent, or app layers.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/db/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/app",
                "@/app/*",
                "@/components",
                "@/components/*",
                "@/agent",
                "@/agent/*",
                "@/services",
                "@/services/*",
                "@/repositories",
                "@/repositories/*",
                "@/validation",
                "@/validation/*",
              ],
              message: "db layer may only import from lib or internal db modules.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
