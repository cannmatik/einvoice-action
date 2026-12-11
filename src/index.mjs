import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const STANDARD_ENDPOINTS = {
  peppol: '/api/peppol/xml-validator-base64',
  'pint-ae': '/api/peppol/pint/ae/base64',
  'pint-aunz': '/api/peppol/pint/aunz/base64',
  'pint-sg': '/api/peppol/pint/sg/base64',
  'pint-jp': '/api/peppol/pint/jp/base64',
  'pint-my': '/api/peppol/pint/my/base64',
  'pint-om': '/api/peppol/pint/om/base64',
  'pint-eu': '/api/peppol/pint/eu/base64',
  germany: '/api/germany/validator-base64',
  france: '/api/france/validator-base64',
  'france-ereporting': '/api/france/e-reporting/validator-base64',
  ksef: '/api/ksef/validator-base64',
};

export function resolveEndpoint(standard) {
  const key = String(standard || 'peppol').trim().toLowerCase();
  if (!Object.hasOwn(STANDARD_ENDPOINTS, key)) {
    throw new Error(
      `Unsupported standard "${standard}". Supported: ${Object.keys(STANDARD_ENDPOINTS).join(', ')}`
    );
  }
  return STANDARD_ENDPOINTS[key];
}

function walkDirectory(dirPath, extRegex) {
  const collected = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collected.push(...walkDirectory(full, extRegex));
    } else if (entry.isFile() && (!extRegex || extRegex.test(entry.name))) {
      collected.push(full);
    }
  }
  return collected;
}

export function expandInputFiles(rawFilesInput, cwd = process.cwd()) {
  const tokens = String(rawFilesInput || '')
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error('Input "files" must provide at least one file path, directory, or glob.');
  }

  const resolved = new Set();

  for (const token of tokens) {
    if (token.includes('*')) {
      const normalized = token.replace(/\\/g, '/');
      const slashIdx = normalized.lastIndexOf('/');
      const baseDir = slashIdx >= 0 ? path.resolve(cwd, normalized.slice(0, slashIdx).replace(/\*.*$/, '') || '.') : cwd;
      const pattern = slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized;
      const regex = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
      if (fs.existsSync(baseDir)) {
        const candidates = normalized.includes('**')
          ? walkDirectory(baseDir, null)
          : fs.readdirSync(baseDir, { withFileTypes: true })
              .filter((e) => e.isFile())
              .map((e) => path.join(baseDir, e.name));
        for (const candidate of candidates) {
          if (regex.test(path.basename(candidate))) {
            resolved.add(candidate);
          }
        }
      }
      continue;
    }

    const fullPath = path.resolve(cwd, token);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Input file or directory not found: ${token}`);
    }
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      for (const file of walkDirectory(fullPath, /\.(xml|pdf)$/i)) {
        resolved.add(file);
      }
    } else {
      resolved.add(fullPath);
    }
  }

  return Array.from(resolved).sort();
}

export function buildStepSummaryMarkdown({ standard, results }) {
  const lines = [
    `### Sorgera E-Invoice Validation (${standard})`,
    '',
    '| File | Status | Fatal | Warnings | Version |',
    '| --- | --- | ---: | ---: | --- |',
  ];

  for (const row of results) {
    const statusLabel = row.passed ? 'PASS' : 'FAIL';
    lines.push(
      `| \`${row.file}\` | ${statusLabel} | ${row.fatalCount} | ${row.warningCount} | ${row.rulesetVersion || '-'} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

function buildPayload({ filePath, standard, version, contentBuffer }) {
  const key = String(standard || 'peppol').trim().toLowerCase();
  const base64 = contentBuffer.toString('base64');
  const fileName = path.basename(filePath);
  const payload = { fileName };

  if (key === 'peppol' || key.startsWith('pint-')) {
    payload.xml = Buffer.from(contentBuffer).toString('utf8');
    if (version) payload.version = version;
    return payload;
  }

  if (key === 'ksef') {
    payload.xml = Buffer.from(contentBuffer).toString('utf8');
    return payload;
  }

  // germany, france, france-ereporting accept Base64 XML or Hybrid PDF
  payload.file = base64;
  if (version) payload.version = version;
  return payload;
}

function setGitHubOutput(outputs, outputFilePath) {
  if (!outputFilePath) return;
  const lines = Object.entries(outputs).map(([k, v]) => {
    const val = typeof v === 'string' ? v : JSON.stringify(v);
    if (val.includes('\n')) {
      const marker = 'EOF_SORGERA';
      return `${k}<<${marker}\n${val}\n${marker}`;
    }
    return `${k}=${val}`;
  });
  fs.appendFileSync(outputFilePath, `${lines.join('\n')}\n`, 'utf8');
}

export async function runAction({
  filesInput = process.env.INPUT_FILES,
  standard = process.env.INPUT_STANDARD || 'peppol',
  version = process.env.INPUT_VERSION || '',
  apiToken = process.env['INPUT_API-TOKEN'] || process.env.INPUT_API_TOKEN || '',
  baseUrl = process.env['INPUT_BASE-URL'] || process.env.INPUT_BASE_URL || 'https://services.sorgera.com',
  failOnWarning = String(process.env['INPUT_FAIL-ON-WARNING'] || process.env.INPUT_FAIL_ON_WARNING || 'false').toLowerCase() === 'true',
  cwd = process.cwd(),
  fetchImpl = globalThis.fetch,
  outputPath = process.env.GITHUB_OUTPUT,
  summaryPath = process.env.GITHUB_STEP_SUMMARY,
  log = console.log,
} = {}) {
  if (!apiToken) {
    throw new Error('Missing required input "api-token". Store your Sorgera token in GitHub Secrets.');
  }

  const endpointPath = resolveEndpoint(standard);
  const targetUrl = `${String(baseUrl).replace(/\/+$/, '')}${endpointPath}`;
  const matchedFiles = expandInputFiles(filesInput, cwd);

  if (matchedFiles.length === 0) {
    throw new Error(`No matching invoice files found for pattern: ${filesInput}`);
  }

  const results = [];
  let hasApiError = false;
  let hasValidationFailure = false;

  for (const absPath of matchedFiles) {
    const relPath = path.relative(cwd, absPath) || path.basename(absPath);
    const contentBuffer = fs.readFileSync(absPath);
    const payload = buildPayload({ filePath: absPath, standard, version, contentBuffer });

    const res = await fetchImpl(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      hasApiError = true;
      const errBody = await res.text().catch(() => '');
      log(`::error file=${relPath}::Sorgera API HTTP ${res.status}: ${errBody.slice(0, 300)}`);
      results.push({
        file: relPath,
        passed: false,
        fatalCount: 1,
        warningCount: 0,
        rulesetVersion: version || null,
        error: `HTTP ${res.status}`,
      });
      continue;
    }

    const data = await res.json();
    const fatalErrors = Array.isArray(data?.errors?.fatal) ? data.errors.fatal : [];
    const warnings = Array.isArray(data?.errors?.warning) ? data.errors.warning : [];
    const fatalCount = Number(data?.summary?.fatal ?? fatalErrors.length ?? 0);
    const warningCount = Number(data?.summary?.warning ?? warnings.length ?? 0);
    const isValid = Boolean(data?.isValid) && fatalCount === 0 && (!failOnWarning || warningCount === 0);

    if (!isValid) {
      hasValidationFailure = true;
    }

    for (const err of fatalErrors) {
      log(`::error file=${relPath}::[${err.id || 'RULE'}] ${err.message || 'Validation error'}`);
    }
    for (const warn of warnings) {
      log(`::warning file=${relPath}::[${warn.id || 'WARN'}] ${warn.message || 'Validation warning'}`);
    }

    results.push({
      file: relPath,
      passed: isValid,
      fatalCount,
      warningCount,
      rulesetVersion: data?.rulesetVersion || null,
    });
  }

  const passedFiles = results.filter((r) => r.passed).length;
  const failedFiles = results.length - passedFiles;
  const overallValid = !hasApiError && !hasValidationFailure && failedFiles === 0;

  if (summaryPath) {
    fs.appendFileSync(summaryPath, buildStepSummaryMarkdown({ standard, results }), 'utf8');
  }

  const report = {
    valid: overallValid,
    standard,
    totalFiles: results.length,
    passedFiles,
    failedFiles,
    results,
  };

  setGitHubOutput(
    {
      valid: String(overallValid),
      'total-files': String(results.length),
      'passed-files': String(passedFiles),
      'failed-files': String(failedFiles),
      'report-json': JSON.stringify(report),
    },
    outputPath
  );

  const exitCode = hasApiError ? 1 : overallValid ? 0 : 2;
  return { exitCode, report };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  runAction()
    .then(({ exitCode }) => process.exit(exitCode))
    .catch((err) => {
      console.error(`::error::${err.message}`);
      process.exit(1);
    });
}
