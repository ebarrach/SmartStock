package smartstock.api

import akka.actor.typed.{ActorRef, ActorSystem}
import akka.actor.typed.scaladsl.AskPattern._
import akka.util.Timeout
import com.sun.net.httpserver.{HttpExchange, HttpServer}
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets.UTF_8
import java.time.Clock
import java.util.concurrent.Executors
import scala.concurrent.{ExecutionContext, Future}
import scala.concurrent.duration._
import scala.util.{Failure, Success}
import scala.util.control.NonFatal
import spray.json._
import smartstock.inventory._
import smartstock.inventory.InventoryJson._
import smartstock.events.StockInputs

final class ApiServer(
    inventory: ActorRef[InventoryActor.Command],
    bind: String = "127.0.0.1",
    requestedPort: Int = 0,
    simulated: Boolean = false,
    clock: Clock = Clock.systemUTC(),
    stockInputs: Option[StockInputs] = None,
    environmentLimits: EnvironmentLimits = EnvironmentLimits(),
    catalog: Catalog = Catalog(false, Vector.empty),
    scanOnlySettings: ScanOnlySettings = ScanOnlySettings()
)(implicit system: ActorSystem[_])
    extends AutoCloseable {
  private val executor = Executors.newFixedThreadPool(4)
  private implicit val ec: ExecutionContext = ExecutionContext.fromExecutor(executor)
  private implicit val timeout: Timeout = Timeout(5.seconds)
  private val analysis = system.systemActorOf(
    smartstock.analytics.AnalysisActor(catalog, clock),
    "analysis-" + java.util.UUID.randomUUID().toString
  )
  private val inputs = stockInputs.getOrElse(new StockInputs(inventory)(system, ec))
  private val server = HttpServer.create(new InetSocketAddress(bind, requestedPort), 32)
  server.setExecutor(executor)

  /** Gets the actual port bound by the HTTP server.
    * @return
    *   The listening TCP port.
    */
  def port: Int = server.getAddress.getPort

  /** Starts processing requests on the bound HTTP server.
    */
  def start(): Unit = server.start()

  /** Stops the server and shuts down its request executor.
    */
  def close(): Unit = { server.stop(0); executor.shutdownNow() }

  /** Converts an inventory rejection to the API error shape.
    * @param e
    *   Domain rejection returned by an actor or route.
    * @return
    *   HTTP status and JSON error body.
    */
  private def error(e: DomainError): (Int, JsValue) =
    e.status -> JsObject("code" -> JsString(e.code), "message" -> JsString(e.message))

  /** Requests the latest state from the canonical inventory writer.
    * @return
    *   A future containing the current inventory snapshot.
    */
  private def snapshot(): Future[Inventory] = inventory.ask[Inventory](InventoryActor.Get.apply)

  /** Submits an idempotent command to the inventory actor.
    * @param operation
    *   Inventory command to apply.
    * @param id
    *   Command identity used for deduplication.
    * @return
    *   A future with a public snapshot or an HTTP error.
    */
  private def execute(operation: InventoryOperation, id: String): Future[(Int, JsValue)] =
    inventory.ask[Either[DomainError, Inventory]](InventoryActor.Execute(operation, id, _)).map {
      case Left(e)      => error(e)
      case Right(state) => 200 -> publicSnapshot(state)
    }

  /** Serializes the public inventory and derives current alerts.
    * @param state
    *   Canonical inventory snapshot to serialize.
    * @return
    *   The snapshot body exposed to API clients.
    */
  private def publicSnapshot(state: Inventory): JsObject = JsObject(
    "products" -> state.products.toJson,
    "batches" -> state.batches.toJson,
    "movements" -> state.movements.toJson,
    "readings" -> state.readings.toJson,
    "alerts" -> InventoryRules.alerts(state, clock, environmentLimits).toJson,
    "simulated" -> JsBoolean(simulated),
    "archivedProductIds" -> state.serverSettings.toVector.flatMap(_.archivedProducts).toJson
  )

  /** Serializes the effective sensor mode and calibration information.
    * @param state
    *   Inventory containing the persisted settings and readings.
    * @return
    *   The public settings object.
    */
  private def settingsJson(state: Inventory): JsObject = {
    val config = state.serverSettings.getOrElse(
      ServerSettings(withoutSensors =
        scanOnlySettings.enabled && scanOnlySettings.scaleDeclaredAbsent
      )
    )
    val sources = state.readings.filter(_.kind == "weight.raw").map(_.source).distinct
    val scales = sources.map { source =>
      val samples = ServerSettingsRules.samples(state, source, clock)
      val last =
        state.readings.reverseIterator.find(r => r.kind == "weight.raw" && r.source == source).get
      JsObject(
        "source" -> JsString(source),
        "detected" -> JsBoolean(samples.size >= 3),
        "samples" -> JsNumber(samples.size),
        "raw" -> JsNumber(last.value),
        "observedAt" -> JsString(last.observedAt)
      )
    }
    JsObject(
      "withoutSensors" -> JsBoolean(config.withoutSensors),
      "persistent" -> JsBoolean(state.serverSettings.nonEmpty),
      "scales" -> JsArray(scales),
      "tare" -> config.tare.toJson,
      "calibration" -> config.calibration.toJson,
      "archivedProducts" -> config.archivedProducts.toJson
    )
  }

  /** Reads and parses the HTTP request body as a JSON object.
    * @param x
    *   Exchange supplying the request stream.
    * @return
    *   The decoded request object.
    */
  private def body(x: HttpExchange): JsObject = {
    require(
      Option(x.getRequestHeaders.getFirst("Content-Type"))
        .exists(_.split(";")(0).trim == "application/json"),
      "Content-Type application/json requis"
    )
    val bytes = x.getRequestBody.readNBytes(65537)
    require(bytes.length <= 65536, "Corps trop volumineux")
    new String(bytes, UTF_8).parseJson.asJsObject
  }

  /** Reads the command identifier used for idempotent mutations.
    * @param x
    *   Exchange supplying the command header.
    * @return
    *   The identifier associated with the HTTP request.
    */
  private def commandId(x: HttpExchange): String =
    Option(x.getRequestHeaders.getFirst("X-Command-Id"))
      .flatMap(value =>
        scala.util
          .Try(java.util.UUID.fromString(value))
          .toOption
          .filter(_.toString.equalsIgnoreCase(value))
          .map(_.toString)
      )
      .getOrElse("")

  /** Dispatches an HTTP request to the corresponding API route.
    * @param x
    *   Exchange carrying the method, path and request data.
    * @return
    *   A future with its status and JSON body.
    */
  private def route(x: HttpExchange): Future[(Int, JsValue)] = {
    val path = x.getRequestURI.getPath.stripSuffix("/")
    val query = Option(x.getRequestURI.getRawQuery)
    if (
      query.nonEmpty && path != "/api/expirations" && path != "/api/v1/analytics" && !(path == "/api/v1/stock" && query
        .exists(q => q == "location=cabinet" || q == "location=bag"))
    )
      return Future.successful(error(DomainError("invalid_query", "Parametres inconnus")))
    (x.getRequestMethod, path) match {
      case ("GET", p) if p.startsWith("/api/v1/operations/") =>
        val operationId = java.util.UUID.fromString(p.stripPrefix("/api/v1/operations/")).toString
        snapshot().map { state =>
          val movement = state.movements.find(m =>
            m.eventId == operationId || m.eventId == inputs.confirmationId(operationId)
          )
          if (movement.nonEmpty || state.sensorInputs.exists(_.operationId == operationId))
            200 -> JsObject(
              "operationId" -> JsString(operationId),
              "status" -> JsString(if (movement.nonEmpty) "confirmed" else "pending"),
              "movement" -> movement.map(_.toJson).getOrElse(JsNull)
            )
          else error(DomainError("operation_unknown", "Operation non recue", 404))
        }
      case ("GET", "/api/v1/settings") => snapshot().map(s => 200 -> settingsJson(s))
      case ("PUT", "/api/v1/settings/sensors") =>
        val data = body(x).fields
        require(data.keySet == Set("withoutSensors"), "Mode explicite requis")
        execute(SetSensorMode(data("withoutSensors").convertTo[Boolean]), commandId(x))
      case ("POST", "/api/v1/calibration/tare") =>
        val data = body(x).fields
        require(data.keySet == Set("source"), "Source requise")
        execute(CaptureScaleTare(data("source").convertTo[String]), commandId(x))
      case ("POST", "/api/v1/calibration/confirm") =>
        val data = body(x).fields
        require(data.keySet == Set("source", "referenceGrams", "tareId"), "Calibration invalide")
        execute(
          CalibrateScale(
            data("source").convertTo[String],
            data("referenceGrams").convertTo[Double],
            data("tareId").convertTo[String]
          ),
          commandId(x)
        )
      case ("POST", p) if p.startsWith("/api/v1/products/") && p.endsWith("/archive") =>
        val data = body(x).fields
        require(data.keySet == Set("expectedGTIN"), "Confirmation identite requise")
        execute(
          ArchiveProduct(
            p.stripPrefix("/api/v1/products/").stripSuffix("/archive"),
            data("expectedGTIN").convertTo[String]
          ),
          commandId(x)
        )
      case ("GET", "/api/v1/scan-only-test") =>
        snapshot().map { state =>
          val refusal = state.serverSettings match {
            case Some(config) =>
              if (config.withoutSensors) None
              else
                Some(
                  DomainError("scan_only_disabled", "Mode avec capteurs : aucune simulation", 409)
                )
            case None => scanOnlySettings.refusal(state, clock)
          }
          val enabled =
            state.serverSettings.map(_.withoutSensors).getOrElse(scanOnlySettings.enabled)
          200 -> JsObject(
            "enabled" -> JsBoolean(enabled),
            "scaleDeclaredAbsent" -> JsBoolean(
              state.serverSettings
                .map(_.withoutSensors)
                .getOrElse(scanOnlySettings.scaleDeclaredAbsent)
            ),
            "allowed" -> JsBoolean(refusal.isEmpty),
            "message" -> JsString(
              refusal
                .map(_.message)
                .getOrElse(
                  "MODE SANS CAPTEURS : choix explicite du serveur, scan sans validation materielle"
                )
            )
          )
        }
      case ("POST", "/api/v1/scan-only-test") =>
        val data = body(x).fields
        require(
          Set("gtin", "lot", "expiration").subsetOf(data.keySet) &&
            data.keySet.subsetOf(Set("gtin", "lot", "expiration", "serial", "direction")),
          "Champs scan invalides"
        )
        val id = commandId(x)
        val operation = ScanOnlyTest(
          data("gtin").convertTo[String],
          data("lot").convertTo[String],
          data("expiration").convertTo[String],
          data.get("serial").map(_.convertTo[String]),
          data.get("direction").map(_.convertTo[String]).getOrElse("auto"),
          scanOnlySettings
        )
        execute(operation, id).map {
          case (200, state: JsObject) =>
            val movement = state
              .fields("movements")
              .convertTo[Vector[JsObject]]
              .find(_.fields("eventId") == JsString(id))
            200 -> JsObject(
              "mode" -> JsString("test sans balance"),
              "operationId" -> JsString(id),
              "movement" -> movement.getOrElse(JsNull),
              "snapshot" -> state
            )
          case other => other
        }
      // Read compatibility with the colleague's clients, using the same inventory actor.
      case ("GET", "/api/health") =>
        Future.successful(200 -> JsObject("status" -> JsString("ok")))
      case ("GET", "/api/inventory") =>
        snapshot().map(s =>
          200 -> JsObject(
            "stock" -> JsObject(
              s.batches.filter(_.location == "cabinet").map(b => b.id -> JsNumber(b.quantity)).toMap
            )
          )
        )
      case ("GET", "/api/expirations") =>
        val parts = query.toVector.flatMap(_.split("&")).map(_.split("=", 2))
        require(
          parts.size <= 1 && parts.forall(p => p.length == 2 && p(0) == "days"),
          "Parametres expiration invalides"
        )
        val days = parts.headOption.map(_(1).toInt).getOrElse(30)
        require(days >= 0 && days <= 3650, "days invalide")
        val limit = java.time.LocalDate.now(clock).plusDays(days)
        snapshot().map { state =>
          val items = state.batches
            .filter(b =>
              b.location == "cabinet" && b.quantity > 0 && !java.time.LocalDate
                .parse(b.expiresOn)
                .isAfter(limit)
            )
            .map { b =>
              val product = state.products.find(_.id == b.productId).get
              JsObject(
                "batchId" -> JsString(b.id),
                "gtin" -> JsString(product.dataMatrix),
                "quantity" -> JsNumber(b.quantity),
                "expiration" -> JsString(b.expiresOn)
              )
            }
          200 -> JsObject("items" -> JsArray(items))
        }
      case ("POST", "/api/scans") =>
        Future.successful(
          error(
            DomainError(
              "operation_required",
              "Utiliser /api/v1/events avec operationId partage et poids calibre ; aucun scan en attente implicite",
              409
            )
          )
        )
      case ("GET", "/api/v1/health") =>
        Future.successful(
          200 -> JsObject("status" -> JsString("ok"), "simulated" -> JsBoolean(simulated))
        )
      case ("GET", "/api/v1/snapshot") => snapshot().map(s => 200 -> publicSnapshot(s))
      case ("GET", "/api/v1/catalog")  => Future.successful(200 -> Catalog.json(catalog))
      case ("GET", "/api/v1/analytics") =>
        val pairs = query.toVector.flatMap(_.split("&")).map(_.split("=", 2))
        require(
          pairs.forall(p => p.length == 2 && p(0) == "months") && pairs.size <= 1,
          "Parametres analyse invalides"
        )
        val months = pairs.headOption.map(_(1).toInt).getOrElse(6)
        require(Set(3, 6, 12)(months), "Periode attendue : 3, 6 ou 12")
        snapshot()
          .flatMap(state =>
            analysis.ask[JsObject](
              smartstock.analytics.AnalysisActor.Calculate(
                state.copy(
                  products = state.products
                    .filterNot(p => state.serverSettings.exists(_.archivedProducts.contains(p.id))),
                  batches = state.batches.filterNot(b =>
                    state.serverSettings.exists(_.archivedProducts.contains(b.productId))
                  )
                ),
                months,
                _
              )
            )
          )
          .map(value => 200 -> value)
      case ("GET", "/api/v1/products") => snapshot().map(s => 200 -> s.products.toJson)
      case ("GET", p) if p.startsWith("/api/v1/products/") =>
        snapshot().map(s =>
          s.products
            .find(_.id == p.stripPrefix("/api/v1/products/"))
            .map(product => 200 -> product.toJson)
            .getOrElse(error(DomainError("not_found", "Produit inconnu", 404)))
        )
      case ("GET", "/api/v1/stock") =>
        snapshot().map { s =>
          val location = query.map(_.stripPrefix("location="))
          200 -> s.batches.filter(b => location.forall(_ == b.location)).toJson
        }
      case ("GET", "/api/v1/movements") => snapshot().map(s => 200 -> s.movements.toJson)
      case ("GET", "/api/v1/readings")  => snapshot().map(s => 200 -> s.readings.toJson)
      case ("GET", "/api/v1/alerts") =>
        snapshot().map(s => 200 -> InventoryRules.alerts(s, clock, environmentLimits).toJson)
      case ("POST", "/api/v1/products") =>
        val json = body(x)
        require(
          json.fields.keySet == Set("id", "name", "dataMatrix", "unitWeightGrams", "minStock"),
          "Champs produit invalides"
        )
        execute(RegisterProduct(json.convertTo[Product]), commandId(x))
      case ("POST", "/api/v1/batches") =>
        val json = body(x)
        require(
          Set("id", "productId", "location", "quantity", "expiresOn").subsetOf(
            json.fields.keySet
          ) &&
            json.fields.keySet.subsetOf(
              Set(
                "id",
                "productId",
                "location",
                "quantity",
                "expiresOn",
                "lotCode",
                "serialInventoryStatus",
                "traceabilityNote"
              )
            ),
          "Champs lot invalides"
        )
        execute(RegisterBatch(json.convertTo[Batch]), commandId(x))
      case ("POST", "/api/v1/batches/empty") =>
        val json = body(x)
        require(
          json.fields.keySet.subsetOf(
            Set(
              "id",
              "productId",
              "location",
              "quantity",
              "expiresOn",
              "lotCode",
              "serialInventoryStatus",
              "traceabilityNote"
            )
          ),
          "Champs lot invalides"
        )
        execute(EnsureEmptyBatch(json.convertTo[Batch]), commandId(x))
      case ("PUT", p) if p.startsWith("/api/v1/batches/") && p.endsWith("/traceability") =>
        val fields = body(x).fields
        require(
          fields.keySet == Set("lotCode", "status", "note"),
          "Champs de tracabilite invalides"
        )
        execute(
          ConfigureBatchTraceability(
            p.stripPrefix("/api/v1/batches/").stripSuffix("/traceability"),
            fields("lotCode").convertTo[String],
            fields("status").convertTo[String],
            fields("note").convertTo[String]
          ),
          commandId(x)
        )
      case ("POST", "/api/v1/movements") =>
        val fields = body(x).fields
        require(
          Set("batchId", "delta").subsetOf(fields.keySet) && fields.keySet.subsetOf(
            Set("batchId", "delta", "kind", "source", "reason")
          ),
          "Champs de mouvement invalides"
        )
        execute(
          AdjustStock(
            fields("batchId").convertTo[String],
            fields("delta").convertTo[Int],
            None,
            fields.get("kind").map(_.convertTo[String]).getOrElse("correction"),
            fields.get("source").map(_.convertTo[String]).getOrElse("manual"),
            fields.get("reason").map(_.convertTo[String]).getOrElse("")
          ),
          commandId(x)
        )
      case ("POST", "/api/v1/events") =>
        val fields = body(x).fields
        require(
          fields.keySet == Set("v", "id", "type", "src", "seq", "ts", "corr", "data"),
          "Enveloppe v1 requise"
        )
        require(
          fields("v") == JsNumber(1) && fields("seq").convertTo[Long] >= 0,
          "Version ou sequence invalide"
        )
        val id = fields("id").convertTo[String]
        require(java.util.UUID.fromString(id).version() == 4, "UUID v4 requis")
        require(fields("corr") == JsNull, "Observation autonome attendue")
        val timestamp = fields("ts").convertTo[String]
        java.time.Instant.parse(timestamp)
        require(timestamp.endsWith("Z") || timestamp.endsWith("+00:00"), "UTC requis")
        val data = fields("data").asJsObject.fields
        if (Set("datamatrix.detected", "weight.changed")(fields("type").convertTo[String])) {
          val kind = fields("type").convertTo[String]
          val rawWeight = kind == "weight.changed" && data.contains("rawDelta")
          val key =
            if (kind == "datamatrix.detected") "code" else if (rawWeight) "rawDelta" else "grams"
          val required = Set("batchId", "operationId", key) ++ (if (rawWeight) Set("deviceSource")
                                                                else Set.empty[String])
          require(
            required.subsetOf(data.keySet) && data.keySet.subsetOf(
              required ++
                (if (kind == "datamatrix.detected") Set("serial", "lot", "expiration")
                 else Set.empty[String])
            ),
            "Stock event fields invalid"
          )
          data.get("serial").foreach { value =>
            val serial = value.convertTo[String]
            require(
              serial.nonEmpty && serial.length <= 20 && !serial.exists(_.isControl),
              "Serie invalide"
            )
          }
          java.util.UUID.fromString(data("operationId").convertTo[String])
          if (kind == "datamatrix.detected") data(key).convertTo[String]
          else data(key).convertTo[Double]
          val input = SensorRecord(
            id,
            data("operationId").convertTo[String],
            fields("src").convertTo[String],
            data("batchId").convertTo[String],
            kind,
            if (Set("serial", "lot", "expiration").exists(data.contains)) JsObject(data.filter {
              case (name, _) =>
                Set("code", "serial", "lot", "expiration")(name)
            })
            else data(key),
            fields("seq").convertTo[Long],
            System.currentTimeMillis()
          )
          (if (rawWeight) inputs.submitRaw(input, data("deviceSource").convertTo[String])
           else inputs.submit(input)).map {
            case Left(e)  => error(e)
            case Right(_) => 200 -> JsObject("corr" -> JsString(id), "status" -> JsString("ok"))
          }
        } else {
          require(data.keySet == Set("value"), "Une mesure value est requise")
          val reading = Reading(
            fields("type").convertTo[String],
            data("value").convertTo[Double],
            fields("src").convertTo[String],
            fields("ts").convertTo[String]
          )
          require(
            reading.observedAt.endsWith("Z") || reading.observedAt.endsWith("+00:00"),
            "UTC requis"
          )
          execute(RecordReading(reading, Some(fields("seq").convertTo[Long])), id).flatMap {
            case (200, _) =>
              Future.successful(200 -> JsObject("corr" -> JsString(id), "status" -> JsString("ok")))
            case other => Future.successful(other)
          }
        }
      case (method, p)
          if Set(
            "/api/v1/products",
            "/api/v1/batches",
            "/api/v1/movements",
            "/api/v1/events",
            "/api/v1/health",
            "/api/v1/snapshot",
            "/api/v1/stock",
            "/api/v1/readings",
            "/api/v1/alerts"
          )(p) =>
        Future.successful(error(DomainError("method_not_allowed", s"Methode $method refusee", 405)))
      case _ => Future.successful(error(DomainError("not_found", "Route inconnue", 404)))
    }
  }
  server.createContext(
    "/",
    x => {
      val response =
        try route(x)
        catch {
          case NonFatal(_) =>
            Future.successful(error(DomainError("invalid_input", "JSON ou champs invalides")))
        }

      /** Writes and closes the JSON response for the current exchange.
        * @param code
        *   HTTP response status.
        * @param value
        *   JSON response body.
        */
      def send(code: Int, value: JsValue): Unit = try {
        val bytes = value.compactPrint.getBytes(UTF_8)
        x.getResponseHeaders.set("Content-Type", "application/json; charset=utf-8")
        x.getResponseHeaders.set("Cache-Control", "no-store")
        x.sendResponseHeaders(code, bytes.length)
        x.getResponseBody.write(bytes)
      } finally x.close()
      response.onComplete {
        case Success((code, value)) => send(code, value)
        case Failure(_) =>
          val (code, value) =
            error(DomainError("service_unavailable", "Service indisponible", 503));
          send(code, value)
      }
    }
  )
}
