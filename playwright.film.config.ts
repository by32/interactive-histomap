import { defineConfig } from '@playwright/test'

// Pure timeline/geometry checks: no browser or development server required.
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.unit.ts',
  fullyParallel: true,
  workers: 3,
})
