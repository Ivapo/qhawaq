# Qhawaq

From Quechua *qhaway*, to watch. Pick a place on the globe and see which real radar
satellite can image it next.

## This repository is public

It holds for every file and every commit message, in drafting, review and build sessions
alike. Notes, briefs and conversations that feed this project are private input: write what
they decide, never copy them in. Never carry over:

- names of the owner's other projects, or of their folders;
- real paths into the owner's folders. The methodology path under "Development flow" is
  the one exception;
- anything about the project's aims that the README does not already say.

**ICEYE** may be named as the source of public data and as the fleet being modelled, and in
no other role. The README says the project is independent and not affiliated with ICEYE.
Its name stays out of the product name, and nothing may look like an ICEYE product. Credit
ICEYE (CC BY 4.0) wherever an open image or its metadata is used, fixtures included.

Before a push, search the tracked files and the commit messages being pushed for all of the
above and show the owner the result. The search terms are private too, so they are not
stored here.

**No demo is published without the owner's explicit yes.**

## Rules for every phase

- **A result carries its working.** A physics function returns the values it used along
  with its answer, and the explanation on screen is drawn from those, never from a second
  calculation.
- **A constant says where it comes from:** published (with the source), measured (with the
  data) or assumed. An assumed one is marked as such on screen.
- **Each model has a page** in `docs/models/`: its equation, its limits and its check.
- **Physics is pure functions of time.** No ECS, no hidden state.
- **Physics worth learning is written by hand** and checked against a library that is not
  shipped.
- **Disk is tight.** Few dependencies, reduced debug info, under 100 MB of data in all, and
  never a whole satellite image: metadata, or partial reads.
- **CelesTrak is a shared service.** Never fetch per page load, and never in a test. Its
  policy allows one download per update, and an update comes at most every 2 hours.
- **No AGPL dependency**, which rules out `nyx-space`.

## Development flow

This repo is developed spec-driven. Two artifacts, one job each:

- **`specs/<name>_spec.md`** — why we decided something, and the plan. Append-only once
  `accepted`; it does not track the code and may drift from it.
- **`rules/<subsystem>.md`** — what is true right now. It **does** track the code, and is
  corrected against its own sources rather than rewritten from scratch — freely, with no
  dated note. Each one declares its own `sources`, `covers` and `max_lines`.

The methodology is `/Users/ivapo/dev/main/spec-driven-dev/spec-authoring.md` — the
frontmatter schema, the phase gate, the review loop; section references below (`§3`,
`§6.1`) resolve against that file. Spec ids are `qhw-NNN`, allocated as
`max(existing) + 1` and never reused.

**The observable this project produces is: pick a place on the globe and see which real
satellite can image it next, when, and why the others cannot.** Every phase says whether it
produces one; a phase that does not is argued for explicitly.

**Before drafting or changing a spec, read `specs/INDEX.md`. Before changing a
subsystem, read `rules/INDEX.md`.** Both are generated from frontmatter by
`spec-lint --write-index` — never hand-edit them.

**A phase is not cleared to build until its own review round has converged** — that is
`reviewed` on the phase, not `status` on the document. Run `/review-spec <spec> --phase N`.

**When a conversation settles on a feature, work §6.1's ordered test before assuming a new
document.** Step 0 asks whether a decision changed at all; step 2 — append a phase to the
spec that owns the subject — is the commonest real answer, and the one a fresh context is
least likely to reach for.

**"Implement Phase N of `specs/X`" carries two standing plan steps and a close-out** (§3).
The plan states a **commit plan** — a phase is one plan, one push, and as many commits as
the work wants — and a **reconciliation step** naming which `rules/` files, which
user-facing documentation and which stanza the phase changes, or "none needed" with a
reason. When the exit gate passes, **write that phase's `shipped` date** into `phases[]`:
`/review-spec` owns `reviewed`, and nothing else owns `shipped`.

**The linter is not on `PATH`, so no git hooks were installed.** It is `bin/spec-lint` in
the directory that holds the methodology file; run it by path against this repo's root
before committing spec or rule changes.
