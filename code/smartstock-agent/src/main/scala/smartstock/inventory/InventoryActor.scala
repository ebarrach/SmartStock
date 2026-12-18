package smartstock.inventory

import akka.actor.typed.{ActorRef, Behavior}
import akka.actor.typed.scaladsl.Behaviors
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.{Files, Path, StandardCopyOption, StandardOpenOption}
import java.time.Clock
import scala.util.control.NonFatal
import spray.json._
import InventoryJson._

trait InventoryStore {
  def load(): Inventory
  def save(state: Inventory): Unit
}
final class FileInventoryStore(path: Path, allowExamples: Boolean = false) extends InventoryStore {

  /** Reads and validates the legacy single-file inventory.
    * @return
    *   Stored inventory, or an empty state if no file exists.
    */
  def load(): Inventory =
    if (Files.exists(path)) {
      val state = Files.readString(path, UTF_8).parseJson.convertTo[Inventory]
      InventoryValidation.validate(state, allowExamples)
    } else Inventory()

  /** Flushes and atomically replaces the legacy single-file inventory.
    * @param state
    *   Snapshot to persist.
    */
  def save(state: Inventory): Unit = {
    val directory = path.toAbsolutePath.getParent
    Files.createDirectories(directory)
    val temp = Files.createTempFile(directory, ".inventory-", ".json")
    try {
      val channel = FileChannel.open(temp, StandardOpenOption.WRITE)
      try {
        val bytes = ByteBuffer.wrap(state.toJson.compactPrint.getBytes(UTF_8))
        while (bytes.hasRemaining) channel.write(bytes)
        channel.force(true)
      } finally channel.close()
      Files.move(
        temp,
        path.toAbsolutePath,
        StandardCopyOption.ATOMIC_MOVE,
        StandardCopyOption.REPLACE_EXISTING
      )
    } finally Files.deleteIfExists(temp)
  }
}

object InventoryValidation {

  /** Checks storage consistency and whether the selected profile accepts example data.
    * @param state
    *   Inventory decoded from durable storage.
    * @param allowExamples
    *   Whether to accept a demonstration dataset.
    * @return
    *   The supplied state after validation.
    */
  def validate(state: Inventory, allowExamples: Boolean): Inventory = {
    require(allowExamples || state.dataset != "demo", "Stockage Demo interdit en mode reel")
    require(Set("real", "legacy", "demo")(state.dataset), "Mode du stockage invalide")
    require(
      state.serverSettings.forall(s =>
        s.modeEpochMillis >= 0 &&
          s.archivedProducts.forall(id => state.products.exists(_.id == id)) &&
          s.tare.forall(t =>
            t.raw.isFinite && t.source.nonEmpty && scala.util
              .Try(java.time.Instant.parse(t.capturedAt))
              .isSuccess
          ) &&
          s.calibration.forall(c =>
            c.source.nonEmpty && c.referenceGrams.isFinite && c.referenceGrams > 0 &&
              c.tareRaw.isFinite && c.loadedRaw.isFinite && c.tareRaw != c.loadedRaw && c.gramsPerRaw.isFinite &&
              scala.util.Try(java.time.Instant.parse(c.measuredAt)).isSuccess
          )
      ),
      "Configuration ou calibration persistee invalide"
    )
    require(
      state.dailyMeasures.forall(d =>
        d.count > 0 && d.min.isFinite && d.max.isFinite && d.min <= d.max && scala.util
          .Try(java.time.LocalDate.parse(d.day))
          .isSuccess
      ),
      "Agregats de mesures invalides"
    )
    require(
      state.readings.forall(r =>
        r.value.isFinite && scala.util.Try(java.time.Instant.parse(r.observedAt)).isSuccess
      ),
      "Historique de mesures invalide"
    )
    require(
      state.baselines.values.forall(b =>
        b.quantity >= 0 && scala.util.Try(java.time.Instant.parse(b.recordedAt)).isSuccess
      ),
      "Etat initial de stock invalide"
    )
    require(
      state.movements.map(_.id).distinct.size == state.movements.size,
      "Identifiants de mouvements dupliques"
    )
    require(
      state.movements.forall(m =>
        m.id.nonEmpty && m.eventId.nonEmpty && m.quantityAfter >= 0 && scala.util
          .Try(java.time.Instant.parse(m.occurredAt))
          .isSuccess
      ),
      "Historique invalide"
    )
    val clock = Clock.systemUTC()
    val checked = state.products
      .foldLeft[Either[DomainError, Inventory]](Right(Inventory())) { (current, product) =>
        current.flatMap(s =>
          InventoryRules
            .execute(s, RegisterProduct(product), java.util.UUID.randomUUID().toString, clock)
        )
      }
      .flatMap { products =>
        state.batches.foldLeft[Either[DomainError, Inventory]](Right(products)) {
          (current, batch) =>
            current.flatMap(s =>
              InventoryRules
                .execute(s, RegisterBatch(batch), java.util.UUID.randomUUID().toString, clock)
            )
        }
      }
    require(checked.isRight, "Invalid persisted inventory; refusing silent reset")
    state
  }
}

object InventoryActor {
  sealed trait Command
  final case class Execute(
      operation: InventoryOperation,
      eventId: String,
      replyTo: ActorRef[Either[DomainError, Inventory]]
  ) extends Command
  final case class Get(replyTo: ActorRef[Inventory]) extends Command

  // Spawn on smartstock.storage-dispatcher: serializes writes away from the router.
  /** Loads the store and creates the canonical inventory writer.
    * @param store
    *   Persistent state repository.
    * @param clock
    *   Clock passed to inventory validation and mutations.
    * @return
    *   The actor behavior serving reads and serialized commands.
    */
  def apply(store: InventoryStore, clock: Clock = Clock.systemUTC()): Behavior[Command] =
    Behaviors.setup { _ =>
      val initial = store.load() // Corrupt storage fails startup, never silently resets stock.
      /** Serves snapshots and publishes state changes only after storage succeeds.
        * @param state
        *   Latest successful inventory state.
        * @return
        *   The command handler with the latest committed inventory.
        */
      def active(state: Inventory): Behavior[Command] = Behaviors.receiveMessage {
        case Get(replyTo) => replyTo ! state; Behaviors.same
        case Execute(operation, id, replyTo) =>
          InventoryRules.execute(state, operation, id, clock) match {
            case Left(error) => replyTo ! Left(error); Behaviors.same
            case Right(next) =>
              try {
                if (next != state) store.save(next)
                replyTo ! Right(next)
                active(next)
              } catch {
                case NonFatal(_) =>
                  replyTo ! Left(DomainError("storage_unavailable", "Ecriture non confirmee", 503))
                  Behaviors.same
              }
          }
      }
      active(initial)
    }
}
