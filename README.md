# Sorgera E-Invoice Compliance Action (`sorgera-einvoice-action`)

Validate **Peppol BIS 3.0/3.1**, **7 global PINT rule-packs** (`ae`, `aunz`, `sg`, `jp`, `my`, `om`, `eu`), **Germany ZUGFeRD 2.5 / XRechnung 3.0**, **France Factur-X 1.09.2 / FNFE CTC V1.4.0.04 / Flux 10 E-Reporting / CDAR**, and **Poland KSeF FA(3)** fixtures automatically in GitHub Pull Requests via [Sorgera Services](https://services.sorgera.com) **REST API `v3.1.2`** or **On-Premise Engine `v1.1.2`**.

## Features

- Emits GitHub workflow `::error` and `::warning` annotations per rule failure
- Writes a Markdown pass/fail table directly to the GitHub Job Summary
- Deterministic exit codes: `0` (all passed), `2` (validation failure), `1` (auth, credit, or transport error)
- Zero external npm dependencies (runs natively on Node 20+)
- Supports Cloud REST API `v3.1.2` (`https://services.sorgera.com`) or self-hosted runners connected to air-gapped Sorgera On-Premise Engine `v1.1.2` (`base-url`)

## Usage

```yaml
name: E-Invoice Compliance Gate
on: [pull_request]

jobs:
  validate-invoices:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Validate Peppol & ZUGFeRD invoices
        uses: cannmatik/einvoice-action@v1
        with:
          files: |
            fixtures/peppol/*.xml
          standard: peppol
          version: '2026-05'
          api-token: ${{ secrets.SORGERA_API_TOKEN }}
```

*(Inside the Sorgera monorepo, reference `uses: ./packages/sorgera-einvoice-action`.)*

## Supported Standards (`standard`)

- `peppol` (Peppol BIS Billing 3.0 / 3.1)
- `pint-ae`, `pint-aunz`, `pint-sg`, `pint-jp`, `pint-my`, `pint-om`, `pint-eu`
- `germany` (ZUGFeRD 2.5 Hybrid PDF/A-3B, XRechnung 3.0 UBL, CII D22B)
- `france` (Factur-X 1.09.2 Hybrid PDF/A-3B, FNFE FR CTC V1.4.0.04 UBL/CII)
- `france-ereporting` (DGFiP Flux 10 & CDAR Cycle de Vie)
- `ksef` (Poland KSeF FA(3) XML)

## Sorgera Platform Alignment & Plans

- **REST API:** `v3.1.2` (`https://services.sorgera.com/docs`)
- **Agent-Native CLI (`@sorgera/cli`):** `v1.1.2` (`npx @sorgera/cli validate ... --json`)
- **On-Premise Enterprise Engine:** `v1.1.2` (`https://services.sorgera.com/on-premise`)
- **Remote Streamable HTTP MCP:** `v1.2.0` (`https://services.sorgera.com/api/mcp`) with **12 annotated tools** (including `render_invoice_pdf` for 100%-field-complete PDF/A-3B rendering in 13 languages including `ar-en` RTL + Studio `templateId`)
- **Canonical 4-Tier Pricing:** `Free €0` (browser validation & Studio preview), `Office €19/mo & €29 365-day pack` (Web & bulk ZIP PDF/A-3B downloads), `Developer API €99/mo` (1,200 Unified Credits, CI/CD + REST + CLI + MCP), `ERP API €249/mo` (6,000 Unified Credits), and `Enterprise & White-Label OEM` (24h XML proof + 30-day credited Production Pilot).

## Links

- **Agent & CI/CD Documentation:** https://services.sorgera.com/docs/agents
- **Pricing & Unified Credits:** https://services.sorgera.com/pricing
- **On-Premise Enterprise (`v1.1.2`):** https://services.sorgera.com/on-premise
- **White-Label OEM:** https://services.sorgera.com/white-label
- **Integrator & SAP Ecosystem Partners:** https://services.sorgera.com/partners
