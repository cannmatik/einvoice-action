# Sorgera E-Invoice Compliance Action (`sorgera-einvoice-action`)

Validate Peppol BIS 3.0/3.1, 7 PINT rule-packs, Germany ZUGFeRD 2.5 / XRechnung 3.0, France Factur-X 1.09 / FNFE CTC / Flux 10 E-Reporting, and Poland KSeF FA(3) fixtures automatically in GitHub Pull Requests.

## Features

- Emits GitHub workflow `::error` and `::warning` annotations per rule failure
- Writes a Markdown pass/fail table directly to the GitHub Job Summary
- Deterministic exit codes: `0` (all passed), `2` (validation failure), `1` (auth, credit, or transport error)
- Zero external npm dependencies (runs natively on Node 20)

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

## Supported Standards (`standard`)

- `peppol` (Peppol BIS Billing 3.0 / 3.1)
- `pint-ae`, `pint-aunz`, `pint-sg`, `pint-jp`, `pint-my`, `pint-om`, `pint-eu`
- `germany` (ZUGFeRD 2.5 Hybrid PDF/A-3B, XRechnung UBL, CII D22B)
- `france` (Factur-X 1.09.2 Hybrid PDF/A-3B, FNFE FR CTC V1.4.0.04 UBL/CII)
- `france-ereporting` (DGFIP Flux 10 & CDAR Cycle de Vie)
- `ksef` (Poland KSeF FA(3) XML)
