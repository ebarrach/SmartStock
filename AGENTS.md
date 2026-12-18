# AGENTS.md — SmartStock

## 1. Project context and scope

SmartStock is an academic project developed at the University of Namur (UNamur), in the Mobile and Ambient Computing course (INFOM453). It is a connected medication cabinet for stock management, traceability and environmental monitoring.

The operational scope is the cabinet: DataMatrix identification, products and batches, stock movements, sensor readings, alerts, inventory history and replenishment suggestions. The emergency bag is an architectural extension; its physical implementation is outside the delivered scope. Do not present planned features, simulated hardware or an untested device as operational.

This repository contains two independent implementations. Preserve their existing behaviour and the academic work of all contributors. Prefer a small, maintainable change over a new architecture.

## 2. Repository map

| Path | Responsibility |
| --- | --- |
| `code/Apk/` | React Native / TypeScript Android application and its own browser target |
| `code/smartstock-agent/` | Scala/Akka engine and HTTP API used by `Apk`; persistent JSON inventory |
| `code/WebApp/` | Independent browser application, Node.js proxy, Scala runtime and launcher |
| `code/WebApp/web/` | Web server, browser assets and medication-name catalogue |
| `code/WebApp/scala/` | Web-specific Scala sources and runtime |
| `code/WebApp/materiel/` | Web-specific hardware sources |
| `code/arduino/`, `code/raspberry/` | Embedded hardware integration |
| `code/gateway/` | Raspberry Pi event gateway, durable outbox and replay |
| `code/connectivity/` | Protocol, contract and integration tests |
| `code/shared/` | OpenAPI specification, examples and versioned event contracts |
| `code/data/` | Default APK agent runtime data directory |
| `code/demo-data/` | Versioned demonstration JSON snapshot |
| `code/tools/` | Launchers, diagnostic and integration tools |
| `method/`, `planning/` | Design, methodology, implementation records and project planning |
| `doc/` | User Guide and Programmer Guide |
| `.github/workflows/` | CI, Qodana and documentation publication |

Read the root `README.md`, the relevant component README, and `CONTRIBUTING.md` before changing a component. Inspect the actual code, configuration and tests when documentation disagrees with implementation. Read any more specific `AGENTS.md` in the affected subtree.

## 3. Non-negotiable architecture rules

- Keep `Apk` and `WebApp` independently runnable. The React Native browser target in `Apk` is not the standalone `WebApp`.
- The APK uses `code/smartstock-agent`; the WebApp uses its own Scala runtime behind its Node proxy. Do not introduce a dependency between the two engines or silently merge their inventory models.
- The APK agent stores inventory in JSON. The Web Scala inventory retains its original in-memory behaviour; its medication-name catalogue is separate. Do not claim that both applications share stock or persistence.
- Keep existing actor boundaries, event processing, API behaviour, UI flows and hardware protocols unless the task explicitly requires a functional change.
- Preserve DataMatrix identifiers, product/batch relationships, serial traceability, stable command/event identifiers, idempotency, correlation and replay behaviour. Do not implement the same stock decision in multiple layers.
- Keep replenishment suggestions advisory; do not generate supplier orders or automatic stock writes without an explicit requirement.
- Preserve the distinction between offline simulation, API-connected demo mode and real hardware operation. API failures must be visible; never silently fall back to mock data.
- When both engines run simultaneously, use separate API ports, data directories where applicable, and intentionally configured MQTT connections. Do not connect both to a real cabinet by default.

## 4. Working procedure

1. Inspect `git status --short`, the current branch and affected files. Respect the user's existing changes and worktrees.
2. Identify the smallest affected component, its contracts, callers and tests. Read relevant design records before proposing architectural changes.
3. Reproduce the issue or establish a baseline where possible; distinguish existing failures from new regressions.
4. Implement a targeted change using existing patterns. Avoid unrelated reformatting, dependency upgrades, generated-file churn and broad refactoring.
5. Update or add focused tests and documentation when behaviour, commands, configuration or interfaces change.
6. Run the relevant checks from the correct working directory. Review `git diff --check` and the final diff.
7. Report changed files, actual verification results, skipped checks, pre-existing failures and remaining risks. Never claim a test or hardware scenario passed if it was not run.

Do not commit, push, merge, publish a release or change branch protection unless explicitly requested. Default contributions target `develop` through a reviewed pull request. Never force-push, reset shared history, use destructive cleanup on a dirty worktree or discard another contributor's changes. Do not delete an apparently unused file until its references, build scripts, CI, runtime loading and historical documentation have been checked.

## 5. Code and documentation conventions

- Follow the component's existing naming, formatting, indentation and language conventions; use its configured formatter and linter.
- Scala: keep business rules in the existing domain/actor layer; preserve typed messages and asynchronous error handling. Use Scaladoc and explicit types at public boundaries.
- TypeScript: preserve typed contracts, repository abstractions and shared React Native/web screens. Avoid unnecessary `any`, unsafe casts and platform-specific regressions.
- JavaScript: retain the existing ESM modules in the WebApp; do not introduce a frontend bundling step without a requirement.
- Python: use type hints for public functions where appropriate, existing test conventions and explicit errors. Preserve gateway replay and durable outbox semantics.
- Document new or modified public functions, methods and classes with a concise one-sentence purpose, typed parameters and return information where applicable (Scaladoc, JSDoc/TSDoc, Python docstrings). Types already expressed in signatures need not be duplicated mechanically. Mention meaningful exceptions, side effects or invariants only when needed. Do not add trivial comments or rewrite unchanged files solely to add documentation.
- Keep dependency manifests and lockfiles consistent. Prefer `npm ci`; do not change versions just to silence a check.
- Preserve existing UI language, visual identity, accessibility and navigation unless requested otherwise.
- Keep the root README a concise entry point; component-specific instructions belong in their own READMEs. Update the OpenAPI contract, event schemas and examples together if an interface changes.
- Preserve the team's LaTeX guide structure and historical records in `method/`. Correct dates only from reliable evidence (Git history, original documents or verified metadata); never invent dates, results, authorship, citations or project milestones.
- Respect UNamur and third-party rights, attribution and the contribution policy. Do not invent a licence or change legal terms; refer unresolved licensing questions to the team.

## 6. Inventory persistence and demo data

Read `method/STOCKAGE_JSON.md` before touching persistence or migration.

- Treat the JSON store as a coherent transactional dataset, not independent editable files. Preserve the single inventory writer, store lock, transaction journal, commit manifest and integrity hashes.
- Preserve `products.json`, `batches.json`, `movements.json`, `units.json`, `receipts.json`, `sensors.json`, `settings.json`, `calibration.json`, `metadata.json` and `commit.json` as a consistent snapshot. Never edit one file by hand to bypass validation.
- Do not reset stock, replace user-entered names or reinject initial fixtures at restart. Initialization must be explicit and limited to an empty store.
- Use temporary isolated storage for automated tests. Never run destructive or failure-injection tests against `code/data/` or a user's active store.
- Keep the versioned demonstration snapshot in `code/demo-data/`. If testing it, stop any writer and copy the complete snapshot to a separate writable runtime directory. Do not modify the tracked fixture during normal application use.
- Update a demo snapshot only intentionally, using the supported writer/export procedure and checking integrity. Never publish real medication inventory, personal information, secrets, temporary files, `store.lock` or an unfinished `transaction.json`.
- Back up the entire store before migration; use supported migration/export tooling and preserve the latest movements and identifiers. Never recover by replacing a newer store with an older snapshot without explicit approval.

## 7. Build and run

Use the existing project toolchain: JDK 21, sbt, Node.js 22.12+ and npm for `Apk`, Node.js 20+ for the WebApp launcher (CI uses Node.js 22), Python 3.12 for CI, and a configured Android SDK for native builds. Verify requirements in component manifests and CI before changing them.

### Independent WebApp (Windows, repository root)

```powershell
.\code\WebApp\lancer-smartstock.ps1
```

The launcher starts the Web Scala API (normally `127.0.0.1:18119`) and the Node proxy (`localhost:5173`). Enter local MQTT settings only for the intended broker. The bundled Scala runtime avoids requiring sbt at startup; use the documented `-Recompiler` option when intentionally rebuilding it. Use `-Lan` only when needed; remote browser camera access requires a trusted HTTPS origin.

### APK agent (Windows, repository root)

```powershell
Push-Location code/smartstock-agent
sbt assembly
Pop-Location
.\code\tools\Start-PhoneServer.ps1 -Mode Demo -Port 18120 -DataDirectory 'build/agent-test'
```

`18120` is an explicit test port to avoid the WebApp's `18119`. The phone-server script itself defaults to `18119` and `code/data`. `Demo` on the server is a profile, not a guarantee of freshly seeded or mocked data. Follow the storage documentation for explicit initialization or a complete demo snapshot. Check the actual launcher parameters rather than assuming legacy API defaults.

### Android development (separate terminals in `code/Apk/`)

```sh
npm ci
npm start
```

```sh
npm run android
```

Metro uses port `8082`. For a USB-connected Android test device, with `adb` available and authorized, the optional tunnel for the example API port is:

```sh
adb devices
adb reverse tcp:18120 tcp:18120
```

Select `http://127.0.0.1:18120` in the application's connection settings. For LAN tests, select the actual reachable host address and port; for an emulator use the appropriate host address. Do not hard-code a developer's personal IP or SDK path. A standalone APK does not require Metro or USB for LAN use.

For the separate React Native browser target, run `npm run web` from `code/Apk/`; check the Vite proxy configuration and avoid a collision with the independent WebApp on port `5173`.

### Android standalone test build (Windows, `code/Apk/android/`)

```powershell
.\gradlew.bat :app:assembleStandalone '-PreactNativeArchitectures=arm64-v8a'
```

See `method/ANDROID_DISTRIBUTION.md` and `method/DEMARRAGE.md` for release and device requirements. Do not change application ID, release signing, versioning, distribution settings or existing published binaries unless explicitly authorized. A Git push is not an Android release. Never expose a keystore, signing password or Play Console credential.

## 8. Required validation

Select checks based on the change. For changes affecting shared contracts or both applications, run the checks of every impacted component. Stop competing services or use isolated ports before integration tests.

### APK agent — `code/smartstock-agent/`

```sh
sbt compile
sbt scalafmtCheckAll
sbt test
sbt assembly
```

### React Native — `code/Apk/`

```sh
npm ci
npm run format:check
npm run lint -- --max-warnings 0
npm run typecheck
npm test -- --runInBand
npm run build:web
```

Run the standalone Android build when native code, permissions, dependencies or packaging change. iOS requires its own macOS/Xcode environment and validation.

### Independent WebApp — repository root

```sh
npm --prefix code/WebApp/web ci
npm --prefix code/WebApp/web test
node code/WebApp/tests/integration-launcher.mjs
```

From `code/WebApp/scala/`, run `sbt package` and `sbt test` for Scala changes. Validate changed JavaScript entry points with `node --check`. Do not replace the bundled runtime unintentionally; the launcher integration test exercises the runtime actually used. The integration test uses a local simulated broker and requires ports `5173` and `18119` to be free. Do not reintroduce duplicated APK-specific Scala suites into the Web module.

### Connectivity and gateway — repository root

```sh
python -m pip install -r code/connectivity/requirements-test.txt
python -m unittest discover -s code/connectivity -v
python -m unittest discover -s code/gateway -v
python -m unittest discover -s code/raspberry -v
```

For changes involving MQTT or USB scanning, build the agent JAR first and run the corresponding smoke tests using isolated storage:

```sh
python -m pip install -r code/connectivity/requirements-mqtt-test.txt
python code/connectivity/mqtt_smoke.py --jar code/smartstock-agent/target/scala-2.13/smartstock-agent.jar
python code/connectivity/usb_scan_smoke.py --jar code/smartstock-agent/target/scala-2.13/smartstock-agent.jar
```

Use the documented platform-specific Java or SDK configuration if required. If a dependency, device, port or platform prevents a check, report the exact blocker instead of weakening the test.

### CI and documentation

- `.github/workflows/ci.yml`: Scala quality/tests and MQTT/USB checks, React Native quality/tests and Android/browser builds, independent WebApp checks, and Python connectivity tests.
- `.github/workflows/qodana_code_quality.yml`: static analysis using configured credentials; never bypass quality checks to obtain a green result.
- `.github/workflows/docs.yml`: manually triggered PDF presence checks and guide artifact publication; it does not compile LaTeX or deploy the application.
- Keep CI paths aligned with the actual repository structure. Check current workflow definitions and trigger rules before reporting CI status.

Do not remove, skip or relax a test solely to make CI pass. A test adjustment must preserve the tested behaviour and be justified. A successful build, simulated test or PDF presence check is not proof of end-to-end usability.

## 9. Hardware, networking and safety

- Target the Raspberry Pi 3 Model B and existing Arduino/Phidget sources. Preserve MQTT topic names, payloads, identifiers, sensor units, calibration and timing contracts.
- Use a local simulated broker and synthetic events by default. Never actuate a real fan, trigger hardware stock movements or write to a live broker without explicit authorization and a suitable test setup.
- Preserve the thermal control and hysteresis behaviour, sensor-failure reporting and expiration rules. Do not change thresholds or calibration arbitrarily; this is an academic prototype, not a validated clinical device.
- Preserve the existing local-network HTTP restrictions and standard HTTPS certificate verification. Never disable TLS verification or the firewall globally, expose the service publicly, or publish network credentials.
- Keep real device checks separate from simulation. Camera/DataMatrix recognition, weight calibration, infrared, humidity, temperature, fan actuation, BLE and phone connectivity require appropriate hardware verification. Do not claim the emergency bag is implemented merely because its network interface is prepared.

## 10. Completion criteria

A task is complete when the requested change is implemented, its scope is respected, relevant contracts and documentation are consistent, and appropriate checks have been run or their limitations explicitly recorded.

In the final report, identify the files changed, the commands actually executed and their outcomes, any effect on the two applications, data or hardware, and remaining validation requirements. State whether changes were committed or pushed only if that action actually occurred.
