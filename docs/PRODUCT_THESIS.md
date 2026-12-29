# PRODUCT_THESIS.md

**Status:** ⚠️ **SOURCE DOCUMENT NOT SUPPLIED** — this file is a tracked placeholder, not a thesis.
**Created:** 2026-12-29 · **Owner action required:** yes · **Decision:** D-001 in [DECISIONS.md](DECISIONS.md)

---

## 1. What was asked for and what was found

`AGENT_BRIEF.md` (pinned 2026-12-29) says:

> SOURCE OF TRUTH: The ServeMind Product Thesis and Master Technical Specification. Before any work,
> save both as docs/PRODUCT_THESIS.md and docs/TECHNICAL_SPECIFICATION.md. Read them fully. Refer to
> section numbers in your reports.

Before writing this placeholder the following were searched, on 2026-12-29:

| Location searched                                              | Method                                                                                                                                         | Result                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This workspace (`/home/user/Resturent`)                        | `find` for `*thesis*`, `*specification*`; `ls -la`                                                                                             | Only `README.md` — no thesis, no spec.                                                                                                                                                                                                                      |
| Git history, all branches (`main`, `arena/8c28ad4c-resturent`) | `git log --all -- '*THESIS*' '*SPECIFICATION*'`; `git ls-tree -r` on both branches                                                             | Never existed under these names on any branch.                                                                                                                                                                                                              |
| Connected Google Drive (owner's My Drive)                      | `list_files` (17 files), `search_files` for `thesis`, `Thesis`, `Specification`, `specification`, `Master Technical`, `ServeMind`, `servemind` | No Product Thesis and no Master Technical Specification. Closest files: ` ServeMind Pd` (the PRD), `ROLE: Principal Software Architect`, `Data base scheme`, `Devolapment MasterPlane`, three `ServeMind_Dashboard*.html` mockups and `ServeMind_Logo.png`. |
| Connected GitHub account (`kashifiltaf0-max`)                  | `gh repo list`                                                                                                                                 | Two repos: `Resturent` (this one) and `Argus` (unrelated). No thesis repository/document.                                                                                                                                                                   |
| Connected Supabase project                                     | `list_projects`                                                                                                                                | Only `Google ai studio QRAUM` (paused). No docs.                                                                                                                                                                                                            |

**Conclusion:** the two documents the brief calls the source of truth have not yet been provided to
this workspace. Per Rule 14 of the brief, this ambiguity is recorded (D-001) and the reversible
default of using the located material (see §3) is applied. **This placeholder must not be treated as
the Product Thesis.** No section numbers may be cited from it.

## 2. What the Product Thesis must contain (for the owner's convenience)

`AGENT_BRIEF.md` says it is the **product** source of truth and is referred to by section number. When
the real document is supplied, it will replace the contents of this file verbatim, with a one-line
provenance header ("source: …, retrieved: …, sha256: …"). Based on the sibling branch's reading of the
project, a document playing the _product thesis_ role needs at least:

1. The problem and the ServeMind bet — why a restaurant operating system + intelligence layer wins
   over disconnected QR-ordering / POS / spreadsheet stacks.
2. Target segments and initial beachhead (single-site vs multi-branch; cuisine/region; table-service
   vs quick-service).
3. The wedge and expansion path — which module earns the first "yes" (QR ordering, KDS, menu
   management), and what earns retention (inventory, profitability, multi-branch intelligence).
4. Differentiation — what ServeMind does that incumbents (Toast/Square/Lightspeed/MenuTiger-style
   tools) do not, and the moats (data, workflows, supply integration, AI grounded in the ledger).
5. Business model — plans, per-branch vs per-org pricing logic, payment take-rate (if any), trial.
6. Success metrics — north star, leading indicators per experience (guest, operations, management,
   multi-branch, intelligence).
7. Non-goals and guardrails — what will not be built (the located PRD §17 already lists some).
8. Evidence base — any research, pilots or assumptions to be validated.

## 3. Reversible default in force until the real document arrives

1. **Product truth** = `docs/PRD.md` after it is imported from the Drive document " ServeMind Pd"
   (it is the only product document the owner has produced: "Complete Product Requirements &
   Technical Foundation", v1.0). Until then, nothing product-shaped is built on this branch beyond
   documentation.
2. **Precedence** when documents conflict: owner's prompt > `AGENT_BRIEF.md` rules > PRD on product
   behaviour > `TECHNICAL_SPECIFICATION.md` (or the sibling's `SYSTEM_ARCHITECTURE.md`) on technical
   structure > `docs/DECISIONS.md` > anything else.
3. Reports cite the PRD by its own section numbers (e.g. "PRD §4 Module A — Guest Experience, A1")
   until this file is populated. Citations of `PRODUCT_THESIS.md` §N are invalid right now.
4. This file is **flagged in the README and in D-001** so no reader mistakes it for an approved
   thesis.

## 4. Definition of done for this file

- [ ] Owner supplies the ServeMind Product Thesis (or confirms in D-001 that the PRD is the thesis).
- [ ] Contents pasted here verbatim; this placeholder text removed.
- [ ] `Status` line changed to "Authoritative — source: …, retrieved …".
- [ ] `docs/README.md` status table updated; D-001 closed.
