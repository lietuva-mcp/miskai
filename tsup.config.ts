import { defineConfig } from 'tsup'

// node22: the published bundle is plain JavaScript. Node 24 is a contributor requirement only: `node --test` reads the
// TypeScript sources directly via native type stripping.
export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  banner: { js: '#!/usr/bin/env node' },
  removeNodeProtocol: false,
})
