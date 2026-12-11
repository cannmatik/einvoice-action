import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildStepSummaryMarkdown,
  expandInputFiles,
  resolveEndpoint,
  runAction,
} from '../src/index.mjs';

test('resolveEndpoint maps all supported standards', () => {
  assert.equal(resolveEndpoint('peppol'), '/api/peppol/xml-validator-base64');
  assert.equal(resolveEndpoint('pint-ae'), '/api/peppol/pint/ae/base64');
  assert.equal(resolveEndpoint('germany'), '/api/germany/validator-base64');
  assert.equal(resolveEndpoint('france'), '/api/france/validator-base64');
  assert.equal(resolveEndpoint('france-ereporting'), '/api/france/e-reporting/validator-base64');
  assert.equal(resolveEndpoint('ksef'), '/api/ksef/validator-base64');
  assert.throws(() => resolveEndpoint('unknown'), /Unsupported standard/);
});

test('runAction returns exit 0 when validation passes and writes GitHub outputs/summary', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorgera-action-pass-'));
  const xmlPath = path.join(tmpDir, 'invoice.xml');
  const outPath = path.join(tmpDir, 'github_output.txt');
  const summaryPath = path.join(tmpDir, 'github_summary.md');
  fs.writeFileSync(xmlPath, '<Invoice/>', 'utf8');

  const result = await runAction({
    filesInput: '*.xml',
    standard: 'peppol',
    apiToken: 'test-token',
    cwd: tmpDir,
    outputPath: outPath,
    summaryPath,
    log: () => {},
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        isValid: true,
        rulesetVersion: '2026-05',
        summary: { fatal: 0, warning: 0 },
        errors: { fatal: [], warning: [] },
      }),
    }),
  });

  assert.equal(result.exitCode, 0);
  assert.equal(result.report.valid, true);
  assert.equal(result.report.passedFiles, 1);
  assert.match(fs.readFileSync(outPath, 'utf8'), /valid=true/);
  assert.match(fs.readFileSync(summaryPath, 'utf8'), /PASS/);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('runAction returns exit 2 on validation errors and 1 on HTTP failure', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorgera-action-fail-'));
  const xmlPath = path.join(tmpDir, 'bad.xml');
  fs.writeFileSync(xmlPath, '<Invoice/>', 'utf8');

  const logs = [];
  const invalidRes = await runAction({
    filesInput: 'bad.xml',
    standard: 'germany',
    apiToken: 'test-token',
    cwd: tmpDir,
    log: (m) => logs.push(m),
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        isValid: false,
        rulesetVersion: 'cii-1.3.17',
        summary: { fatal: 1, warning: 0 },
        errors: { fatal: [{ id: 'BR-DE-15', message: 'Missing Leitweg-ID' }], warning: [] },
      }),
    }),
  });
  assert.equal(invalidRes.exitCode, 2);
  assert.ok(logs.some((l) => l.includes('BR-DE-15')));

  const httpErrRes = await runAction({
    filesInput: 'bad.xml',
    standard: 'france',
    apiToken: 'test-token',
    cwd: tmpDir,
    log: () => {},
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      text: async () => 'Insufficient credits',
    }),
  });
  assert.equal(httpErrRes.exitCode, 1);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('expandInputFiles and buildStepSummaryMarkdown format cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorgera-action-glob-'));
  fs.writeFileSync(path.join(tmpDir, 'a.xml'), '<Invoice/>', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'b.pdf'), '%PDF', 'utf8');
  const matched = expandInputFiles(tmpDir, tmpDir);
  assert.equal(matched.length, 2);

  const md = buildStepSummaryMarkdown({
    standard: 'peppol',
    results: [{ file: 'a.xml', passed: true, fatalCount: 0, warningCount: 0, rulesetVersion: '2026-05' }],
  });
  assert.match(md, /\| `a\.xml` \| PASS \| 0 \| 0 \| 2026-05 \|/);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
