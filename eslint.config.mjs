import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

const SHARED_RESTRICTED_IMPORTS = [
  "error",
  {
    paths: [
      {
        name: "@/utils",
        importNames: ["formatDateTime", "formatDate"],
        message:
          "Use useTimezone().formatDateTime / formatDateOnly in React components, or import pure formatters from '@/lib/timezone/timezone' with an explicit timeZone.",
      },
      {
        name: "@/lib/utils",
        importNames: ["formatDateTime", "formatDate"],
        message:
          "Use useTimezone().formatDateTime / formatDateOnly in React components, or import pure formatters from '@/lib/timezone/timezone' with an explicit timeZone.",
      },
      {
        name: "../../utils",
        importNames: ["formatDateTime", "formatDate"],
        message:
          "Import pure formatters from '@/lib/timezone/timezone' with an explicit timeZone instead of static utils.",
      },
    ],
  },
];

const BASE_RESTRICTED_SYNTAX = [
  {
    selector: "CallExpression[callee.property.name='toLocaleDateString']",
    message:
      "Do not use Date.prototype.toLocaleDateString(). Use useTimezone().formatDateTime(..., { style: 'date' }) or formatDateOnly().",
  },
  {
    selector: "CallExpression[callee.property.name='toLocaleTimeString']",
    message:
      "Do not use Date.prototype.toLocaleTimeString(). Use useTimezone().formatDateTime(..., { style: 'time' }).",
  },
  {
    selector:
      "CallExpression[callee.property.name='toLocaleString'][callee.object.type='NewExpression'][callee.object.callee.name='Date']",
    message:
      "Do not use new Date(...).toLocaleString(). Use useTimezone().formatDateTime().",
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(slice|split)$/][callee.object.type='CallExpression'][callee.object.callee.property.name='toISOString']",
    message:
      "Do not slice/split toISOString(). Use formatDateKeyInTimeZone() or addDaysDateOnly().",
  },
  {
    selector:
      "MemberExpression[property.value=0][object.type='CallExpression'][object.callee.property.name='split'][object.arguments.0.value='T']",
    message:
      "Do not use .split('T')[0]. Use formatDateOnly() or formatDateKeyInTimeZone().",
  },
  {
    selector:
      "NewExpression[callee.name='Date'][arguments.0.type='Literal'][arguments.0.value=/^\\d{4}-\\d{2}-\\d{2}$/]",
    message:
      "Do not pass a Z-less YYYY-MM-DD literal to new Date(). Use formatDateOnly() or endOfDateInTimeZoneMs().",
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(getHours|getMinutes|getDate|getDay|getMonth|getFullYear|setHours|toDateString)$/]",
    message:
      "Do not use local Date getters/setters. Use formatDateKeyInTimeZone() or helpers in src/lib/timezone/timezone.ts.",
  },
  {
    selector: "NewExpression[callee.name='DateTimeFormat']",
    message:
      "Do not instantiate Intl.DateTimeFormat outside src/lib/timezone/**. Use shared helpers in src/lib/timezone/timezone.ts.",
  },
  {
    selector:
      "CallExpression[callee.object.name='Intl'][callee.property.name='DateTimeFormat']",
    message:
      "Do not call Intl.DateTimeFormat outside src/lib/timezone/**. Use shared helpers in src/lib/timezone/timezone.ts.",
  },
];

export default [
  {
    ignores: [".next/**", ".dist-test/**", "node_modules/**", "out/**"],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/timezone/**", "src/tests/**"],
    plugins: {
      "react-hooks": reactHooks,
    },
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "no-restricted-imports": SHARED_RESTRICTED_IMPORTS,
      "no-restricted-syntax": ["error", ...BASE_RESTRICTED_SYNTAX],
    },
  },
  {
    files: ["src/lib/timezone/**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
    },
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "no-restricted-imports": SHARED_RESTRICTED_IMPORTS,
    },
  },
];
