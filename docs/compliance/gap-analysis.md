# Gap analysis and implementation plan

**Audited:** branch `claude/app-setup-x02wqg` at commit `715a00a`, on 21 December 2026.
**Checked against:** [standards-register.md](./standards-register.md). References such as S1 and S5 point to rows in that register.

This audit was written by an AI. It needs technical review by a competent person before anyone relies on it.

## Compliance workflow (target)

The project brief sets out 16 stages, and each stage carries one of the brief's statuses. Here is what the app currently covers for each stage.

| # | Stage | App today | Gap |
|---|---|---|---|
| 1 | Customer, property, contract | Job record | No contract or consumer-code record (C1/C2), no MCS scheme or route selection |
| 2 | EPC and funding | None | No EPC import marked as a suggestion only, no BUS evidence |
| 3 | Planning and sound | Single-position sound estimate | See **G1** and **G6** |
| 4 | DNO / IDNO | Checklist tick only | No DNO identity, maximum demand, fuse or approval evidence (S3 3.1.7) |
| 5 | Room-by-room heat loss | Yes | Input provenance only at survey level (**G8**); room types outside Table 1 |
| 6 | Heat-pump selection | Yes | Output ignores flow temperature (**G4**); illustrative catalogue (**G5**) |
| 7 | Emitters | Yes | MCS 021 band not verified (S10) |
| 8 | Hydraulics and pipework | Yes | Schematic fixed in PR 1 |
| 9 | Hot water and electrical | Partial | Hot water check tests the cylinder setpoint, not 5.6.6 heat pump flow ≥ 55 °C; no 45 × N demand (5.6.2) |
| 10 | Manufacturer checks | None | No evidence snapshot (manual, revision, page, URL, date checked) |
| 11 | Installation evidence | None | No evidence list or photos |
| 12 | Commissioning | Checklist and three readings | Targets don't come from the design; no variance check |
| 13 | Handover | Briefing date | 5.9.2 pre-installation pack and 7.2.1 signed declaration not generated |
| 14 | Competent-person review | None | No reviewer, approval or sign-off lock |
| 15 | MCS certification | Deadline calculator | Counts from handover, not commissioning (**G3**) |
| 16 | Final evidence pack | Reports | Reports don't show rule versions, sources or unresolved warnings |

## Gaps, highest risk first

| ID | Gap | Rule | Risk |
|---|---|---|---|
| **G1** | The sound check passes at **42 dB(A)**. The verified limit is **37.0 dB LAeq,5min** at **every** assessment position. The app also uses one position only, a flat 5 dB barrier correction instead of the Type 1/2 × view matrix, Q from "mounting position" instead of a count of reflective surfaces, no rejection of more than 3 surfaces, no 0.1 rounding, no multi-unit sum, and no warning that a pass does not by itself give permitted development rights | S5 cl. 1.2, 1.3, Steps 2–8 | **Critical.** A unit up to 5 dB over the legal permitted development threshold shows a green PASS. Customer and installer face planning enforcement |
| **G2** | The hybrid 55%-at-55 °C check uses `output × 0.6`, an invented ratio, as the heat pump's output at 55 °C. Combined sources ≥ 100% is not checked | S1 5.5.2 | **High.** A pass/fail built on a value no manufacturer published |
| **G3** | The certificate deadline counts 10 working days from **handover**. The verified rule is 10 working days from **commissioning**. Code comments cite the old "cl. 7.1.1" | S1 7.2.2 | High. Can show "on time" after the deadline has passed |
| **G4** | Sizing uses output against external temperature only, ignoring flow temperature. The scope check uses rated (badge) capacity | S1 5.5.1(e), s.1 | High |
| **G5** | Catalogue performance, sound and minimum-volume values are illustrative, yet they drive PASS badges | Brief: never guess manufacturer values | High. Mitigated by warnings, but the green badges remain |
| **G6** | No planning gateway: no Class G limbs (number of units, 1.5 m³ / 0.6 m³, roof, listed building, conservation area), no jurisdiction | P1 G.1–G.3, P2 | High |
| **G7** | PASS/FAIL language suggests compliance. The brief's status vocabulary is not used, and nothing stops a project looking "compliant" from calculations alone | Brief | Medium–High |
| **G8** | No per-input provenance (Measured / Verified / Imported / Assumed / Estimated / Overridden / Verification required) | Brief | Medium |
| **G9** | No rule or calculation versions stored on projects, so editions can't be preserved for historic jobs | Brief, change control | Medium |
| **G10** | Hot water check is `designTempC ≥ 55` (cylinder setpoint) rather than heat pump flow ≥ 55 °C at design conditions. Code comments cite superseded "MIS 3005 cl. 4.2.4" | S1 5.6.6 | Medium |
| **G11** | No 5.5.5 alternative ≤ 55 °C design when flow is above 55 °C | S1 5.5.5 | Medium |
| **G12** | No competent-person review or approval lock; signed projects can still be edited | Brief | Medium |
| **G13** | MCS 021 emitter band thresholds and the 50 °C / 65 °C bivalent boiler limits are unverified | S10 | Medium. Label as unverified |
| **G14** | Commissioning targets aren't taken from the design and manufacturer data; differences aren't investigated | Brief | Medium |

## Calculation risks
- `calc/sound.ts`: wrong limit, wrong barrier model, wrong Q model (G1).
- `ComplianceScreen` and `GuidedSetup`: hybrid output is `× 0.6` (G2).
- `calc/commissioning.ts`: wrong start date for the deadline (G3).
- `data/heatPumps.ts`: illustrative curves have no flow-temperature dimension (G4, G5).
- Glycol pressure-drop benchmark still unresolved (see VALIDATION.md).

## Missing evidence controls
Manufacturer evidence snapshot, sound assessment table per position with a site sketch (MCS 020 a) cl. 1.7), DNO application and approval, Building Control / Competent Person Scheme notification, contract and consumer code, BUS documents, commissioning measurements against targets, signed handover declaration (7.2.1), and competent-person approval.

## Required tests and migrations
- Versioned rule tests, one file per rule edition, for example `mcs020a.issue1_1.test.ts`. Include the worked examples from MCS 020 a) Appendix A once a competent person has transcribed them.
- **Migration:** designs saved before the new sound model keep their old inputs, are marked **Verification required**, and are never silently re-passed.
- Store a `rulesetVersion` on each project for sizing, sound and deadline rules (G9).

## Implementation plan (one small PR each)
1. **G1** MCS 020 a) Issue 1.1 sound assessment: 37.0 dB, multiple positions and units, surface count, barrier matrix, rounding, permitted development caveat, and a migration for saved designs. *(Next PR.)*
2. **G2** Remove the invented 55 °C ratio. Require the manufacturer's figure or show `MANUFACTURER_VERIFICATION_REQUIRED`, and add the combined ≥ 100% check.
3. **G3** Deadline from the commissioning date, with clause references corrected to 7.2.2.
4. **G5 / G7** Replace PASS/FAIL with the brief's statuses. Anything that rests on illustrative catalogue data shows "Verification required".
5. **G6** Planning gateway for Class G (England) and a jurisdiction selector.
6. **G9 / G12** Store rule versions on projects, add competent-person review, lock projects after sign-off.
7. **G8** Per-input provenance.
8. **G10 / G11** Hot water 5.6.6 check, 45 × N demand, and the ≤ 55 °C alternative design.
9. **G4** Flow-temperature-aware output from manufacturer data. Scope check on design output.
10. **G13 / G14** Verify MCS 021, and add commissioning variance against design targets.

## Highest-risk issue to fix first
**G1.** The sound check passes heat pumps against 42 dB(A) when the verified MCS 020 a) limit is 37.0 dB at every assessment position. The app can show a green PASS for a unit that fails the legal permitted development threshold by up to 5 dB.
