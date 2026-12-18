# SmartStock — Smart Medication Cabinet

SmartStock is a connected medication cabinet developed at the **University of Namur (UNamur)**. It combines DataMatrix identification, sensor measurements and event-driven software to manage medication stock, monitor storage conditions and provide traceability through Android and web interfaces.

**Academic project — Mobile and Ambient Computing.** Hardware integration and acceptance must be distinguished from software simulation and automated testing.

[![CI — Quality and Tests](https://github.com/ebarrach/SmartStock/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/ebarrach/SmartStock/actions/workflows/ci.yml)
[![Qodana — Code Quality](https://github.com/ebarrach/SmartStock/actions/workflows/qodana_code_quality.yml/badge.svg?branch=develop)](https://github.com/ebarrach/SmartStock/actions/workflows/qodana_code_quality.yml)
[![Docs — PDF Guides](https://github.com/ebarrach/SmartStock/actions/workflows/docs.yml/badge.svg)](https://github.com/ebarrach/SmartStock/actions/workflows/docs.yml)

[GitHub Actions](https://github.com/ebarrach/SmartStock/actions) · [Android README](code/Apk/README.md) · [Standalone WebApp README](code/WebApp/README.md) · [Programmer Guide](doc/ProgrammerGuide/PDF/ProgrammerGuideEn.pdf) · [User Guide](doc/UserGuide/PDF/UserGuideEn.pdf)

> **CI note:** Status badges report GitHub Actions results, not physical hardware validation. The PDF workflow runs on manual dispatch; no automatic documentation deployment is claimed.

## Why SmartStock?

- **Improve stock visibility:** register products and batches, inspect quantities, and follow stock movements.
- **Preserve traceability:** correlate DataMatrix readings and weight events with identified operations.
- **Monitor storage conditions:** capture temperature, humidity and infrared events and report deviations.
- **Support timely action:** display expiry warnings, operational alerts and replenishment suggestions.
- **Provide multiple interfaces:** Android application, a React Native browser target and an independent WebApp.
- **Enable reproducible demonstrations:** isolate mock data and persistent JSON demonstration datasets from hardware operation.

## Official documentation

- [User Guide (PDF)](doc/UserGuide/PDF/UserGuideEn.pdf)
- [Programmer Guide (PDF)](doc/ProgrammerGuide/PDF/ProgrammerGuideEn.pdf)
- [Quick start and deployment](method/DEMARRAGE.md)
- [Android application README](code/Apk/README.md)
- [Web application README](code/WebApp/README.md)

The official guides are maintained by the team in LaTeX.

## Project description

- **Project name:** SmartStock
- **Project type:** Connected medication cabinet / academic AIoT system
- **Institution:** University of Namur — Faculty of Computer Science
- **Platforms:** Raspberry Pi-based cabinet, Android and web interfaces
- **Core technologies:** Scala/Akka, React Native, TypeScript, Node.js, Python, MQTT, REST/OpenAPI and JSON

## Key features and implementation status

SmartStock identifies medication using DataMatrix codes and correlates identification events with weight measurements to support stock operations. The cabinet monitors environmental conditions and provides information through a smartphone or computer.

The project covers:

- Product registration, medication identification and management of multiple batches.
- Stock consultation, additions, withdrawals and manual quantity corrections.
- Movement history and medication traceability.
- Temperature, humidity, weight and infrared sensing.
- Alerts for abnormal environmental conditions, approaching expiration dates, expired medication and sensor failures.
- Inventory analysis and replenishment suggestions in the Android application and its browser variant. Suggestions do not automatically place supplier orders.
- Explicit demonstration modes and communication with the cabinet through the implemented interfaces.

The emergency bag is an architectural extension intended to communicate over Bluetooth Low Energy (BLE), while the cabinet uses Wi-Fi. Its network interface is prepared, but the physical bag and its complete operational workflow have not been developed. The current embedded reference is the Raspberry Pi 3 Model B; older NFC and Raspberry Pi 4 references in historical documents do not describe the current design.

## Software architecture

The repository contains two independently runnable implementations. They share the SmartStock project objectives, but do not share a live inventory or a single Scala runtime.

```mermaid
flowchart TD
    H[Cabinet hardware and sensor events]
    H -->|MQTT / configured interfaces| A[SmartStock Agent — Scala/Akka]
    H -->|MQTT / configured interfaces| W[Web Scala engine]
    A --> J[(Persistent JSON store)]
    A <-->|HTTP API| M[React Native Android application]
    A <-->|HTTP API / proxy| B[React Native browser variant]
    W <-->|HTTP API| N[Node.js proxy]
    N <-->|HTTP| U[Standalone WebApp]
    W --> I[In-memory inventory]
```

The diagram represents logical interfaces, not a requirement to connect both implementations to the same hardware simultaneously. Only connect both to the same MQTT broker intentionally.

| Component | Android / browser variant | Standalone WebApp |
| --- | --- | --- |
| Directory | `code/Apk/` | `code/WebApp/` |
| Interface | React Native, React, TypeScript | Browser JavaScript, Node.js proxy |
| Scala backend | `code/smartstock-agent/` | `code/WebApp/scala/` |
| Inventory | Persistent JSON store in API mode | In-memory stock |
| Browser development port | 5173 | 5173 |
| Default Scala API port | 8081 | 18119 |
| Demonstration | Offline simulated data or separate API demo store | Local simulated broker for integration tests |

The Android module also provides a browser build using shared React Native screens. This is distinct from the standalone WebApp. Both browser servers use port 5173 by default; run them separately or configure different ports.

### Event processing and persistence

The Android application's Scala/Akka agent separates event correlation, inventory management, API transport and thermal decisions. DataMatrix and weight events are correlated using a shared operation identifier. Stable command identifiers and deduplication protect against repeated stock operations. The agent also computes temperature-based fan decisions with hysteresis.

A tested software withdrawal scenario is:

```text
Weight change + DataMatrix detection
  -> Scala stock validation
  -> Stock 40 -> 39
  -> One persisted stock movement
```

The standalone WebApp retains its own Scala inventory behavior in memory. Its medication name catalog is stored in `code/WebApp/web/data/medication-names.json`, with an optional override through `SMARTSTOCK_NAMES_FILE`. This catalog is not a persistent stock database.

## Project structure

```text
SmartStock/
├── .github/                 GitHub workflows and repository configuration
├── code/
│   ├── Apk/                 Android application and React Native browser variant
│   ├── WebApp/              Standalone Web application
│   │   ├── web/             Node proxy and browser interface
│   │   ├── scala/           Web Scala engine and runtime
│   │   ├── materiel/        Web-specific hardware sources
│   │   ├── scripts/         Launcher scripts
│   │   └── tests/           Integration tests
│   ├── smartstock-agent/    Scala/Akka service used by the APK
│   ├── demo-data/           Versioned JSON demonstration dataset
│   ├── shared/              API and event contracts
│   ├── arduino/             Arduino firmware
│   ├── raspberry/           Raspberry Pi hardware integration
│   ├── gateway/             Event emission, calibration and durable replay
│   ├── connectivity/        Communication and contract tests
│   └── tools/               Build, startup and integration scripts
├── doc/                     Official documentation
├── method/                  Analysis, design and implementation documentation
├── structure.txt            Repository structure reference
└── README.md
```

The tree is a summary of the main components, not an exhaustive file listing.

## Getting started

### Requirements

- JDK 21 and sbt for Scala development and rebuilding the engines.
- Node.js 22.12 or newer and npm for the Android module; the standalone WebApp requires Node.js 20 or newer.
- Android SDK, platform-tools (ADB) and a configured Android device or emulator for native development.
- Python and the relevant dependencies for gateway and connectivity tests.
- PowerShell for the Windows launch commands below.

All commands in the following quick-start sections start from the repository root unless otherwise indicated.

### 1. Standalone WebApp

```powershell
.\code\WebApp\lancer-smartstock.ps1
```

Enter the Raspberry Pi address and MQTT password when prompted. The launcher starts the Scala runtime and Node proxy and prints the browser URL, normally <http://localhost:5173>. The Scala API uses `127.0.0.1:18119` by default.

Use `-Lan` to expose the Web server to the local network. Camera access from another device requires a trusted HTTPS origin. Stop the launcher with Ctrl+C.

The browser files are served directly from `web/public/`; no frontend bundle step is required. The bundled Scala runtime allows startup without sbt. Use the launcher option `-Recompiler` with sbt installed to rebuild it, or run `sbt package` in `code/WebApp/scala/` to build a candidate without replacing the bundled runtime.

See the [WebApp README](code/WebApp/README.md) for further details.

### 2. Android application and Scala agent

The Android module supports explicit offline demonstration data and a real HTTP API. The following Windows example starts a separate API demonstration service on port 18120, leaving the standalone WebApp API port available.

Build the agent:

```powershell
Push-Location code/smartstock-agent
sbt assembly
Pop-Location
```

Start the API with an isolated demonstration data directory:

```powershell
.\code\tools\Start-PhoneServer.ps1 -Mode Demo -Port 18120 -DataDirectory 'build/recette-consolidation-demo'
```

To use the versioned demonstration dataset instead, stop the service and copy the JSON files into a separate working directory before starting it:

```powershell
New-Item -ItemType Directory -Force -Path .\build\demo-local
Copy-Item .\code\demo-data\*.json .\build\demo-local\
.\code\tools\Start-PhoneServer.ps1 -Mode Demo -Port 18120 -DataDirectory 'build/demo-local'
```

The versioned dataset is a demonstration snapshot, not a shared live database. Keep runtime writes separate from the reference files.

In another terminal, install the mobile dependencies and start Metro:

```powershell
cd code/Apk
npm ci
npm start
```

In a further terminal, launch the Android application:

```powershell
cd code/Apk
npm run android
```

For a USB-connected Android phone with USB debugging enabled, forward the API port:

```powershell
adb devices
adb reverse tcp:18120 tcp:18120
```

Select API mode in the application connection settings and use `http://127.0.0.1:18120`. For an emulator, the host is normally reachable at `10.0.2.2`. For network deployment, configure a reachable API address and the appropriate HTTPS and firewall settings.

The connection profile and Demo/API selection are retained across restarts. `apiBaseUrl` in `code/Apk/app.json` defines the initial choice when no saved configuration exists; `null` selects simulated data. API mode refreshes every five seconds and does not silently fall back to mock data when communication fails.

### 3. React Native browser variant

Start the APK agent on its default port 8081 for the standard Vite proxy configuration, then run:

```powershell
cd code/Apk
npm ci
npm run web
```

Open <http://127.0.0.1:5173> and select `/agent` as the API address. The development proxy forwards requests to `http://127.0.0.1:8081`. Use `npm run build:web` for the browser build. Production hosting requires an appropriate HTTPS proxy or API CORS configuration. Native camera and BLE features are not exposed by this browser variant.

### 4. Scala agent — direct startup

From `code/smartstock-agent/`:

```sh
sbt compile
sbt "runMain smartstock.ServiceMain"
```

Alternatively:

```sh
sbt assembly
java -jar target/scala-2.13/smartstock-agent.jar --demo
```

The `--demo` option seeds an empty store with demonstration stock. The default service address is `127.0.0.1:8081`.

- Health: <http://127.0.0.1:8081/api/v1/health>
- Snapshot: <http://127.0.0.1:8081/api/v1/snapshot>

Configuration includes `SMARTSTOCK_DATA`, `SMARTSTOCK_BIND`, `SMARTSTOCK_PORT`, `SMARTSTOCK_CORRELATION_MS` (default 5000) and `SMARTSTOCK_WEIGHT_TOLERANCE_GRAMS` (default 0.5). Temperature and humidity limits are configured through `SMARTSTOCK_TEMP_MIN`, `SMARTSTOCK_TEMP_MAX`, `SMARTSTOCK_HUMIDITY_MIN` and `SMARTSTOCK_HUMIDITY_MAX`. Prefer the startup guide for current storage paths and deployment options.

### Android release

For an Android build without Metro, see the [release and signing instructions](method/DEMARRAGE.md#5-android-autonome-et-wi-fi-local). Keep private signing keys and passwords outside version control. The iOS project is supplied, but requires macOS, Xcode and CocoaPods and is not presented as a validated release.

## Hardware and communication

The cabinet combines a Raspberry Pi 3 Model B, Arduino firmware, DataMatrix capture and weight, temperature, humidity and infrared sensing. The gateway provides event emission, a durable SQLite outbox, stable identifiers, replay support, calibration tools and a prepared systemd service definition.

The [OpenAPI 3.1 specification](code/shared/api/openapi.yaml) documents the shared HTTP contract. The APK agent exposes products, stock, movements, readings, alerts and snapshots under `/api/v1/`. Shared examples and versioned event envelopes are available under `code/shared/`.

For hardware setup, refer to:

- [Gateway README](code/gateway/README.md)
- [MQTT integration](method/INTEGRATION_MQTT.md)
- [Wi-Fi and Android](method/WIFI_ANDROID.md)

For the WebApp MKR sketch, copy `arduino_secrets.example.h` to the ignored `arduino_secrets.h` and configure network and broker credentials locally. Do not commit credentials.

## Tests and validation

### APK and Scala agent

From `code/Apk/`:

```sh
npm ci
npm run format:check
npm run lint -- --max-warnings 0
npm run typecheck
npm test -- --runInBand
```

From `code/smartstock-agent/`:

```sh
sbt scalafmtCheckAll
sbt test
sbt assembly
```

The Scala suites cover API behavior, event correlation, inventory persistence, replay, restart and thermal decisions.

### Standalone WebApp

From the repository root:

```sh
npm --prefix code/WebApp/web test
node code/WebApp/tests/integration-launcher.mjs
```

Keep ports 5173 and 18119 free for the launcher integration test. It starts the Web services with a local simulated broker and exercises the Web Scala runtime through the proxy. The Scala suites targeting the APK agent belong to `code/smartstock-agent/`, rather than the independent Web engine.

To check the Web Scala sources, run `sbt package test` from `code/WebApp/scala/`. This does not replace the launcher integration test.

### Connectivity and gateway

From the repository root:

```sh
python -m pip install -r code/connectivity/requirements-test.txt
python -m unittest discover -s code/connectivity -v
python -m unittest discover -s code/gateway -v
```

`SMARTSTOCK_API_URL` enables contract checks against a running agent. `code/tools/integration_smoke.py` exercises the HTTP/Scala-Akka pipeline with simulated data.

Additional references:

- [MVP acceptance criteria](method/analysis/2026-10-29%20–%20MVP_ACCEPTANCE.md)
- [Scala/Akka architecture](method/design/2026-12-18%20–%20SCALA_ACTORS.md)
- [Mobile workflows](method/design/MOBILE_PARCOURS.md)
- [Replenishment calculations](method/PREVISION.md)

## CI/CD and code quality

Three GitHub Actions workflows are versioned in [`.github/workflows/`](.github/workflows/):

| Workflow | Triggers | Checks and output |
| --- | --- | --- |
| [`ci.yml`](.github/workflows/ci.yml) | Push to `develop`; pull requests targeting `develop` or `main`; manual dispatch | Scala compile, formatting, tests and assembly; MQTT and USB integration smoke tests; React Native formatting, lint, TypeScript, unit tests, web build and Android standalone test APK; standalone WebApp package, JavaScript and launcher tests; Python connectivity, gateway and Raspberry Pi tests. |
| [`qodana_code_quality.yml`](.github/workflows/qodana_code_quality.yml) | Push to `develop`; pull requests targeting `develop` or `main`; manual dispatch | JetBrains Qodana static code analysis. Execution depends on the configured `QODANA_TOKEN` and workflow environment. |
| [`docs.yml`](.github/workflows/docs.yml) | **Manual dispatch only** | Checks that both official PDF guides are nonempty and uploads them as a `guides-pdf` workflow artifact. It does not publish to a website. |

### Overview of the pipeline

```mermaid
flowchart TD
    Start["Push to develop / PR to develop or main"]
    CI["CI — Quality & Tests"]
    Q["Qodana — static analysis"]
    S["Scala/Akka: format, compile, test, assembly"]
    M["React Native: lint, typecheck, unit tests, web and APK builds"]
    W["WebApp: Scala package, JavaScript and launcher tests"]
    P["Python: connectivity, gateway and Raspberry Pi tests"]
    R["Results in GitHub Actions / pull request"]
    Manual["Manual dispatch"]
    D["Docs: check PDF files"]
    A["Upload guides-pdf artifact"]

    Start --> CI
    Start --> Q
    CI --> S
    CI --> M
    CI --> W
    CI --> P
    S --> R
    M --> R
    W --> R
    P --> R
    Q --> R
    Manual --> D --> A
```

The jobs are checks, not a fully automated release pipeline: no container publishing, deployment to a production environment, Play Store upload or automatic merge is defined by these workflows. The diagram does not imply a mandatory sequential gate between jobs.

### Branching and contributions

Development changes are proposed through feature or integration branches and reviewed in pull requests toward `develop`, in line with [CONTRIBUTING.md](CONTRIBUTING.md). The consolidation branch keeps the APK and standalone WebApp separately runnable; merging it is a separate review decision.

## Current limitations and future work

Software tests and demonstration data do not establish full physical integration. Sensor calibration, physical fan actuation, native-device acceptance, BLE and end-to-end hardware operation require validation on the actual equipment. The two applications retain separate stock states; synchronizing them is outside the current consolidation scope.

The emergency bag remains an extension of the architecture rather than a completed physical subsystem. Future improvements could include assisted DataMatrix positioning and capture, dedicated weighing areas for medication storage, and simplified Raspberry Pi network provisioning through a smartphone.

## Academic context

SmartStock is developed at the **University of Namur (UNamur)** as part of the Mobile and Ambient Computing academic project. It combines software engineering, embedded systems, IoT and distributed communication.

### Authors

- Samuel AMANI KINYONGOLO
- Esteban BARRACHO
- Ayoub EL MANSOURI
- Jonathan KONDOLI NKEBI
- Pablo ROJAS LOPEZ
- Ana TELLERIA RODRIGUEZ

## License and contributions

SmartStock is a university project. Consult [LICENSE](LICENSE), [CONTRIBUTING.md](CONTRIBUTING.md) and the [`legal/`](legal/) directory before reusing or distributing its code, documentation or visual assets.

**License verification required:** at the time this README was prepared, the repository's `LICENSE` file contained only `Exemple`, which is not an operative license text. The previously stated **CC BY-ND 4.0** status must **not** be treated as verified until the repository maintainers and UNamur confirm and publish the applicable terms. In particular, do not assume that contributions automatically assign rights or that a license covers third-party dependencies and branding.

Contributors should work on a branch based on `develop`, run the relevant checks, avoid committing credentials or personal data, and open a pull request. Consult the [contribution guide](CONTRIBUTING.md) for the current process.

## Copyright and notices

The project may incorporate third-party dependencies, documentation and visual resources with their own terms. Retain the required attribution and obtain any permissions necessary for redistribution or reuse. Legal enforcement and ownership questions must be handled under the applicable rights and agreements, rather than inferred from the README.
