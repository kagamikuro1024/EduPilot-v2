import { defineConfig } from '@playwright/test';
import base from '../playwright.config';
import { cell } from './fixture';

export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: ['switch.spec.ts', 'rl23.spec.ts'],
  grep: new RegExp(`^.*\\b${cell.case} `),
  projects: base.projects?.filter((project) => project.name === cell.project),
  outputDir: '/tmp/fixture-r2-results',
  timeout: 120_000,
});
