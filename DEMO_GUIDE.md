# ZenOps CMDB Business Services — Multi-Currency & Risk Calculation Guide

## 1. Health Bands & Trust Target (`src/lib/services/bands.ts`)
- **Trust Target**: `80%`
- **Healthy**: score `>= 80` (`Target met`)
- **At risk**: score `60–79` (`Below trust target`)
- **Critical**: score `< 60` (`Below trust target`)

## 2. Indicative FX Rates (`src/lib/currency.ts`)
All FX rates are relative to `1 USD` (`base: "USD"`, labelled `"Indicative rates"`):
- `USD`: `1.00` (`$`, `en-US`)
- `INR`: `83.20` (`₹`, `en-IN` lakh/crore grouping & compact `Cr`/`L`/`K`)
- `EUR`: `0.92` (`€`, `de-DE`)
- `GBP`: `0.79` (`£`, `en-GB`)
- `AED`: `3.6725` (`AED`, `en-AE`)
- `SGD`: `1.34` (`S$`, `en-SG`)
- `AUD`: `1.54` (`A$`, `en-AU`)
- `JPY`: `151.4` (`¥`, `ja-JP`, `0` decimals)

Conversion is **display-only** (`amount * (toRate / fromRate)` rounded once at display time). Missing FX rates fall back to the source currency amount with a `Rate unavailable` badge.

## 3. Financial Exposure Formulas
- **Revenue per hour**: Declared hourly business value on the Business Service CI (`revenuePerHour`, with `revenueCurrency`, `revenueSource`, and `revenueValidFrom`).
- **RTO exposure**: `Revenue per hour * (RTO minutes / 60)`.
- **Revenue at risk (summary)**: Sum of hourly revenue of services strictly below the trust target (`< 80%`).
- **Outage impact simulator**: `Revenue per hour * (Simulated outage minutes / 60)` (labelled `"Estimate, not a forecast"`).

## 4. Seeded Mixed-Currency Demo Data (`src/services/mock-data.ts`)
- **Payments API (`CI-1008`)**: `$85,000 / hr` (`USD`, `Finance validated`)
- **Customer Web Portal (`CI-1009`)**: `₹35,00,000 / hr` (`INR`, `Finance validated`)
- **Order Processing (`CI-1040`)**: `€26,000 / hr` (`EUR`, `Declared by owner`)
- **Data Warehouse (`CI-1041`)**: `$12,000 / hr` (`USD`, `Declared by owner`)
- **Legacy HR (`CI-1042`)**: `$4,500 / hr` (`USD`, `Estimated`)
