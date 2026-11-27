# Engineering Standards

Write code the way a senior engineer on a strong team would: simple, clear, conventional, and easy for the next person to change. Optimize for the reader, not for looking thorough.

## 1. Before writing code

- **Read first.** Look at the existing code, structure, naming, and patterns before adding anything. Match what's there unless it's clearly wrong — consistency beats personal preference.
- **Understand the actual problem.** Restate the goal in one sentence. If requirements are ambiguous and the choice matters, ask. Don't guess silently.
- **State assumptions and tradeoffs** for anything non-trivial: what you're choosing, what you're rejecting, and why.
- **Plan before large changes.** For multi-file work, outline the design (modules, responsibilities, data flow) before implementing.
- **Check for existing solutions** in the codebase, standard library, or an already-installed dependency before writing new code. Don't add a dependency for something a few lines can do; don't hand-roll something a mature, standard library already does well (auth, crypto, date handling, parsing).

## 2. Design principles

- **Simplest thing that works.** Build for today's requirements. No speculative features, hooks, or configuration "for later" (YAGNI).
- **No abstraction without a second use case.** No interfaces with one implementation, no factories for one class, no base classes with one subclass, no wrapper that only forwards calls. Duplicate twice before abstracting; abstract on the third.
- **Every abstraction must earn its place.** If you can't name the concrete problem a layer/class/indirection solves right now, inline it.
- **Single responsibility.** Each module, class, and function does one thing that can be named clearly. If the name needs "and" or "manager"/"helper"/"utils", reconsider the split.
- **Clear boundaries, simple insides.** Separate concerns at the edges (I/O, transport, business logic, persistence), keep each piece straightforward inside. Dependencies point inward: business logic never imports framework/HTTP/DB details.
- **Prefer composition over inheritance.** Prefer plain functions and data over classes when there's no state to manage.
- **Make illegal states unrepresentable.** Use types, enums, and validation at boundaries so bad data can't flow inward.
- **Pure core, side effects at the edges.** Keep logic deterministic and testable; push I/O, time, randomness, and network calls outward.
- **Use the boring, industry-standard solution.** Follow the conventions of the language and framework in use (idiomatic patterns, standard project layout, standard tooling). Clever is a cost, not a feature.

## 3. Architecture

- Organize by feature/domain when a project grows; by layer is fine while small. Don't pre-create empty layers or folders.
- Typical backend flow: **transport (routes/controllers) → service (business logic) → data access (repositories/queries)**. Routes handle HTTP only; services contain no HTTP or SQL; data access contains no business rules.
- Keep config in one place, loaded from the environment. No hardcoded secrets, URLs, or magic values.
- Validate and parse input at the system boundary; trust it internally.
- Keep data models separate from transport schemas when they genuinely differ; don't duplicate them when they don't.
- Design for change where change is likely (external APIs, storage, business rules) — nowhere else.

## 4. Code quality

- **Naming is the documentation.** Descriptive, unabbreviated, intention-revealing names. Functions are verbs, values are nouns, booleans read as questions (`is_active`, `has_access`).
- **Small functions, shallow nesting.** Use early returns and guard clauses instead of nested `if`s. If a function doesn't fit on one screen, it probably does too much.
- **No magic numbers or strings** — name them as constants.
- **Type everything** the language allows. No `any`/untyped escapes without a reason.
- **Delete dead code.** No unused imports, variables, parameters, or functions.
- **Immutability by default.** Avoid shared mutable state and hidden globals.
- **Follow the formatter and linter** configured in the project. Don't fight them, don't hand-format.

## Testing
- After each change, run only the relevant tests: `pytest -q -x --tb=short <test file or -k pattern>`
- When fixing failures, use `pytest -q --lf`
- Run the full suite (`pytest -q`) before declaring a task done 

## 5. Error handling

- Fail fast and loudly on programmer errors; handle expected failures (bad input, network, not-found) deliberately.
- Catch specific exceptions, only where you can do something useful. Never swallow errors silently or use bare `except`/`catch` blocks.
- Don't add error handling for impossible cases or wrap every line in try/except.
- Error messages should say what went wrong and include the relevant context (IDs, values), without leaking secrets.
- Use the project's logging setup, at appropriate levels. No stray `print`/`console.log` left in.


## 7. Changes and scope

- **Make surgical changes.** Touch only what the task requires. No drive-by refactors, reformatting, or renames in unrelated code — suggest them separately instead.
- Don't change public interfaces, schemas, or dependencies without saying so explicitly.
- Keep diffs reviewable: one logical change at a time.
- Leave the code you touched slightly cleaner than you found it, within scope.

## 8. Anti-slop checklist — never do these

- Over-engineered patterns (factories, strategies, registries, managers, abstract bases) for problems that don't need them
- Defensive checks for things that cannot happen
- Excessive or obvious comments, emoji in code, decorative banners
- Placeholder/TODO implementations presented as finished; fake data or stubbed logic without saying so
- Silently weakening a test, skipping a failing test, or changing assertions to make tests pass
- Hardcoding values to satisfy a test case
- Inventing APIs, flags, or library functions — verify against real docs or source if unsure
- Generic names: `data`, `info`, `handler`, `process`, `do_stuff`, `utils.py`, `helpers.py`, `temp`
- Reimplementing standard-library functionality
- Massive functions or files that mix concerns
- Unrequested features, options, or config knobs
- Verbose summaries or README/docs files nobody asked for

## 9. Verify before calling it done

- Run the formatter, linter, type checker, and tests. Fix what fails — don't claim success without running them.
- Re-read the diff as a reviewer would: Is anything unnecessary? Could it be simpler? Would a new team member understand it without explanation?
- If something couldn't be verified or is incomplete, say so plainly.

## 10. Communication

- Be concise. Explain design decisions and tradeoffs briefly; don't recap every step.
- Flag risks, open questions, and anything you weren't sure about.
- If the requested approach seems wrong, say so and propose the better option before implementing.