package smartstock.events

import akka.actor.typed.{ActorRef, ActorSystem}
import akka.actor.typed.scaladsl.AskPattern._
import akka.util.Timeout
import smartstock.inventory._
import java.util.UUID
import java.nio.charset.StandardCharsets.UTF_8
import scala.concurrent.{ExecutionContext, Future}
import scala.concurrent.duration._
import spray.json._
import spray.json.DefaultJsonProtocol._

/** Durable sensor inbox -> pure correlation -> engine/domain confirmation -> ledger. */
final class StockInputs(
    inventory: ActorRef[InventoryActor.Command],
    windowMillis: Long = 5000,
    toleranceGrams: Double = 0.5
)(implicit
    system: ActorSystem[_],
    ec: ExecutionContext
) {
  private implicit val timeout: Timeout = Timeout(5.seconds)
  private var tail: Future[Unit] = Future.successful(())
  private val correlator = new Correlator(windowMillis, toleranceGrams)

  /** Submits a stock command to the canonical writer.
    * @param op
    *   Command to persist.
    * @param id
    *   Stable command identifier.
    * @return
    *   A future containing the updated inventory or its rejection.
    */
  private def execute(op: InventoryOperation, id: String): Future[Either[DomainError, Inventory]] =
    inventory.ask[Either[DomainError, Inventory]](InventoryActor.Execute(op, id, _))

  /** Derives the deterministic identifier used by the stock command.
    * @param operationId
    *   Shared scan and weight correlation identifier.
    * @return
    *   Command UUID for this operation.
    */
  private def businessId(operationId: String): String =
    UUID.nameUUIDFromBytes((operationId + ":confirmed").getBytes(UTF_8)).toString

  /** Derives the identifier used to find the confirmed stock movement.
    * @param operationId
    *   Operation identifier returned to the scanner.
    * @return
    *   The corresponding movement command UUID.
    */
  def confirmationId(operationId: String): String = businessId(operationId)

  /** A producer must provide a real raw delta and the SAME operation/source/batch as the scan. */
  def submitRaw(input: SensorRecord, deviceSource: String): Future[Either[DomainError, Boolean]] =
    inventory.ask[Inventory](InventoryActor.Get.apply).flatMap { state =>
      state.serverSettings.flatMap(_.calibration).filter(_.source == deviceSource) match {
        case None =>
          Future.successful(
            Left(DomainError("calibration_required", "Calibration de cette balance requise", 409))
          )
        case Some(model) =>
          val raw = input.value.convertTo[Double]
          val grams = raw * model.gramsPerRaw
          if (!raw.isFinite || !grams.isFinite || grams == 0)
            Future.successful(Left(DomainError("invalid_weight", "Variation brute invalide")))
          else
            submit(
              input.copy(value =
                JsObject(
                  "grams" -> JsNumber(grams),
                  "rawDelta" -> JsNumber(raw),
                  "deviceSource" -> JsString(deviceSource),
                  "calibrationId" -> JsString(model.id)
                )
              )
            )
      }
    }

  /** Converts a durable sensor record into the correlator input type.
    * @param input
    *   Persisted sensor record to interpret.
    * @return
    *   The corresponding scan or weight observation.
    */
  private def observation(input: SensorRecord): SensorInput = input.kind match {
    case "datamatrix.detected" =>
      ScanInput(
        UUID.fromString(input.id),
        UUID.fromString(input.operationId),
        input.source,
        input.batchId,
        input.value match {
          case obj: JsObject => obj.fields("code").convertTo[String]
          case other         => other.convertTo[String]
        }
      )
    case "weight.changed" =>
      WeightInput(
        UUID.fromString(input.id),
        UUID.fromString(input.operationId),
        input.source,
        input.batchId,
        input.value match {
          case obj: JsObject => obj.fields("grams").convertTo[Double]
          case value         => value.convertTo[Double]
        }
      )
  }

  /** Persists one sensor input and attempts to complete its operation.
    * @param input
    *   Scan or weight observation submitted for correlation.
    * @return
    *   A future reporting rejection, pending data or a confirmed stock write.
    */
  def submit(input: SensorRecord): Future[Either[DomainError, Boolean]] = synchronized {
    val result = tail.recover { case _: Exception => () }.flatMap { _ =>
      inventory.ask[Inventory](InventoryActor.Get.apply).flatMap { initial =>
        val batch = initial.batches.find(_.id == input.batchId)
        val product = batch.flatMap(b => initial.products.find(_.id == b.productId))
        if (batch.isEmpty || product.isEmpty)
          Future.successful(Left(DomainError("unknown_batch", "Lot inconnu", 404)))
        else if (
          input.kind == "datamatrix.detected" && input.value.isInstanceOf[JsObject] && {
            val metadata = input.value.asJsObject.fields
            val lot = metadata.get("lot").map(_.convertTo[String]).orElse(batch.get.lotCode)
            lot.isEmpty || batch.get.lotCode != lot ||
            metadata.get("expiration").exists(_.convertTo[String] != batch.get.expiresOn) ||
            initial.batches.count(b =>
              b.productId == product.get.id && b.location == batch.get.location &&
                b.expiresOn == batch.get.expiresOn && (b.lotCode == lot || b.id == product.get.dataMatrix + "-" + lot.get)
            ) != 1
          }
        )
          Future.successful(
            Left(DomainError("ambiguous_batch", "Lot physique absent, incoherent ou ambigu", 409))
          )
        else if (
          initial.receipts.contains(businessId(input.operationId)) && !initial.sensorInputs.exists(
            _.id == input.id
          )
        )
          Future.successful(Left(DomainError("operation_finished", "Operation deja terminee", 409)))
        else
          correlator
            .accept(
              CorrelationState(),
              observation(input),
              product.get,
              batch.get,
              input.receivedAt
            )
            ._2 match {
            case Left(error) =>
              Future.successful(
                Left(
                  DomainError(
                    error.code,
                    if (error.code == "unit_weight_missing")
                      "Masse unitaire non renseignee : validation scan/poids indisponible"
                    else "Observation invalide"
                  )
                )
              )
            case Right(_) =>
              execute(RecordSensor(input), input.id).flatMap {
                case Left(error) => Future.successful(Left(error))
                case Right(state) if state.receipts.contains(businessId(input.operationId)) =>
                  Future.successful(Right(true))
                case Right(state) =>
                  val records = state.sensorInputs.filter(r =>
                    r.operationId == input.operationId &&
                      r.source == input.source && r.batchId == input.batchId &&
                      !state.serverSettings
                        .exists(s => s.modeEpochMillis > 0 && r.receivedAt <= s.modeEpochMillis)
                  )
                  var correlation = CorrelationState()
                  var candidate: Either[CorrelationError, Option[StockCandidate]] = Right(None)
                  records.foreach { record =>
                    val step = correlator.accept(
                      correlation,
                      observation(record),
                      product.get,
                      batch.get,
                      record.receivedAt
                    )
                    correlation = step._1; candidate = step._2
                  }
                  candidate match {
                    case Left(error) =>
                      Future.successful(Left(DomainError(error.code, "Correlation refusee")))
                    case Right(None) => Future.successful(Right(false))
                    case Right(Some(value)) =>
                      val op = AdjustStock(
                        value.batchId,
                        value.delta,
                        Some(batch.get.quantity),
                        if (value.delta < 0) "consumption" else "replenishment",
                        input.source,
                        "sensor-correlation",
                        records
                          .find(_.kind == "datamatrix.detected")
                          .flatMap(_.value match {
                            case obj: JsObject => obj.fields.get("serial").map(_.convertTo[String])
                            case _             => None
                          })
                      )
                      InventoryRules.execute(
                        state,
                        op,
                        businessId(input.operationId),
                        java.time.Clock.systemUTC()
                      ) match {
                        case Left(error) => Future.successful(Left(error))
                        case Right(_) =>
                          execute(
                            ConfirmSensorStock(
                              op,
                              state.serverSettings.map(_.modeEpochMillis).getOrElse(0L)
                            ),
                            businessId(input.operationId)
                          ).map(_.map(_ => true))
                      }
                  }
              }
          }
      }
    }
    tail = result.map(_ => ())
    result
  }
}
