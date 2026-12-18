# SmartStock Web

This application comes from `feature/version-final` at `f716904a097e98d0108ceebf9f7ab5226a4d305a`. The Node server and browser files are under `web/`. The matching Scala sources and launcher runtime are under `scala/`.

The Web proxy uses the Web Scala API at `127.0.0.1:18119` by default, while the browser connects to the Node proxy at `localhost:5173`. The APK uses the separate `code/smartstock-agent` service and its JSON store. When both are running, assign a different API port to the APK service and select that port in the APK. The two versions have separate stock state and must only be connected to the same hardware broker intentionally.

From the repository root on Windows, with Node.js 20+ and JDK 21:

```powershell
.\code\WebApp\lancer-smartstock.ps1
```

Enter the Raspberry Pi address and the MQTT password at the prompts. The launcher starts both services and prints the URL when the proxy is ready. `-Lan` additionally makes the Web server available on the local network. Direct camera access from another device requires a trusted HTTPS origin. Stop the launcher with Ctrl+C.

The browser code is served directly from `web/public/`; there is no frontend bundle step. The bundled Scala runtime lets the launcher start without sbt. To rebuild that runtime from its sources, use `-Recompiler` with sbt installed, or run `sbt package` in `scala/` to build a candidate without replacing the bundled runtime.

```powershell
npm --prefix code/WebApp/web test
node code/WebApp/tests/integration-launcher.mjs
```

The integration test starts both services with a local simulated broker. Keep ports 5173 and 18119 free for it. It exercises the Web Scala runtime through the proxy. The Scala suites for the APK agent run from `code/smartstock-agent/` with `sbt test`. That module contains the original nine duplicate suites and the three updated suites for the same scenarios and contracts.

The Scala Web inventory retains its original in-memory behavior. Product names are stored in `web/data/medication-names.json`, with an optional local override through `SMARTSTOCK_NAMES_FILE`. The Web version of the Phidget publisher and MKR sketch are under `materiel/`. To build the MKR sketch, copy `arduino_secrets.example.h` to the ignored `arduino_secrets.h` and supply the device's network and broker settings locally. The MQTT topics and sketch behavior are inherited from the source branch.
