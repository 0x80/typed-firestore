# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with
code in this repository.

## Commands

### Root-Level Commands (via Turborepo)

- `pnpm build` - Build all packages
- `pnpm check-types` - Type check all packages
- `pnpm check-lint` - Run oxlint with type-aware linting
- `pnpm check-format` - Check code formatting with oxfmt
- `pnpm format` - Auto-format code with oxfmt
- `pnpm test` - Run tests across all packages
- `pnpm clean` - Clean dist directories in all packages

### Package-Level Commands

Run from within a package directory (e.g. `packages/server/`):

- `pnpm build` - Build the package with tsdown
- `pnpm check-types` - TypeScript type checking
- `pnpm test` - Run tests (where configured)
- `pnpm clean` - Remove dist directory and build artifacts

## Architecture Overview

This is a monorepo containing typed Firestore libraries for different
environments. Each package is published independently to NPM under the
`@typed-firestore/*` scope.

### Packages

1. **`packages/server`** (`@typed-firestore/server`) - Server-side Firestore
   abstractions for firebase-admin and firebase-functions
2. **`packages/react`** (`@typed-firestore/react`) - React hooks and utilities
   for Firestore with Firebase web SDK
3. **`packages/react-native`** (`@typed-firestore/react-native`) - React Native
   hooks and utilities for Firestore with React Native Firebase
4. **`packages/rest`** (`@typed-firestore/rest`) - Firestore over the REST API
   for runtimes where no SDK can run (Cloudflare Workers, Deno, Bun, edge). No
   dependencies; needs only `fetch` and `crypto.subtle`. Unlike the others it
   owns its own wire-format conversion, auth and query building rather than
   wrapping an SDK, so it enables `strict` in its tsconfig and carries a real
   test suite.

### Keeping the Client Packages in Sync

`packages/react` and `packages/react-native` should offer the same API on
different SDKs, but share no code. Make every change to the public API or to its
behavior in both packages, in the same pull request, including the tests and the
pages under `docs/react` and `docs/react-native`. React Native already has
hooks that React lacks, such as the `*Result` hooks. That gap is not a precedent
for new ones.

Let them differ only where the SDKs or platforms do, or where the user asks for
it, and give the reason in the pull request description.

`src/observer/registry.ts` and `src/__tests__/observer.test.ts` are identical in
both packages. Copy any edit to the other one.

### Tooling

- **Package manager**: pnpm (workspaces)
- **Build orchestrator**: Turborepo
- **Build tool**: tsdown (powered by rolldown)
- **Linting**: oxlint with type-aware checking
- **Formatting**: oxfmt
- **Testing**: vitest
- **TypeScript**: 6.0.0-beta

### Code Conventions

- Use named exports (avoid default exports)
- Comments use JSDoc style (`/** ... */`) for both single and multi-line
- Path alias `~` maps to `src/` directory (resolved by tsdown)
- Use `node:` prefix for built-in modules

## Development Workflow

After completing work, always run:

- `pnpm check-types` - Type check all packages
- `pnpm check-lint` - Lint with oxlint
- `pnpm check-format` - Check formatting with oxfmt
