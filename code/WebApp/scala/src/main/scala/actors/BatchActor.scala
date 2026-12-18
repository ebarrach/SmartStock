package smartstock.actors

import akka.actor.typed.{ActorRef, Behavior}
import akka.actor.typed.scaladsl.Behaviors
import smartstock.model.{MedicationBatch, StockMovement}
import java.time.{Instant, LocalDate}

/** Inventaire et historique des mouvements acceptes, en memoire. */
object BatchActor {
  sealed trait Command
  sealed trait BatchResult
  case class BatchAdded(batch: MedicationBatch) extends BatchResult
  case class BatchUpdated(batch: MedicationBatch) extends BatchResult
  case class BatchRejected(reason: String) extends BatchResult

  case class AddBatch(batch: MedicationBatch, replyTo: ActorRef[BatchResult]) extends Command
  case class AddToBatch(id: String, quantity: Int, replyTo: ActorRef[BatchResult]) extends Command
  case class RemoveFromBatch(id: String, quantity: Int, replyTo: ActorRef[BatchResult]) extends Command
  case class FindBatch(id: String, replyTo: ActorRef[Option[MedicationBatch]]) extends Command
  case class GetAllStock(replyTo: ActorRef[Map[String, Int]]) extends Command
  case class GetAllBatches(replyTo: ActorRef[Vector[MedicationBatch]]) extends Command
  case class GetExpirationAlerts(today: LocalDate, days: Int, replyTo: ActorRef[Vector[MedicationBatch]]) extends Command
  case class GetHistory(replyTo: ActorRef[Vector[StockMovement]]) extends Command

  /**
   * Creates the in-memory batch actor with an empty stock and movement history.
   * @return The initial Web batch behavior.
   */
  def apply(): Behavior[Command] = running(Map.empty, Vector.empty)

  /**
   * Builds a movement for a Web batch using the current time.
   * @param batch Batch affected by the operation.
   * @param quantity Quantity moved.
   * @param operation Recorded movement type.
   * @return A movement carrying the medication and batch identities.
   */
  private def movement(batch: MedicationBatch, quantity: Int, operation: String): StockMovement =
    StockMovement(batch.medicationId, quantity, operation, Instant.now(), Some(batch.batchId))

  /**
   * Handles Web batch queries and changes using immutable actor state.
   * @param stock Batches indexed by batch identifier.
   * @param history Confirmed movements in recording order.
   * @return The command handler for the supplied stock and history.
   */
  private def running(stock: Map[String, MedicationBatch], history: Vector[StockMovement]): Behavior[Command] =
    Behaviors.receiveMessage {
      case AddBatch(batch, reply) =>
        if (batch.batchId.trim.isEmpty || batch.medicationId.trim.isEmpty || batch.quantity <= 0 || stock.contains(batch.batchId)) {
          reply ! BatchRejected("Lot invalide ou deja present")
          Behaviors.same
        } else {
          reply ! BatchAdded(batch)
          running(stock.updated(batch.batchId, batch), history :+ movement(batch, batch.quantity, "ADD"))
        }

      case AddToBatch(id, n, reply) =>
        stock.get(id) match {
          case Some(b) if n > 0 && n <= Int.MaxValue - b.quantity =>
            val updated = b.copy(quantity = b.quantity + n)
            reply ! BatchUpdated(updated)
            running(stock.updated(id, updated), history :+ movement(b, n, "ADD"))
          case _ =>
            reply ! BatchRejected("Lot absent ou quantite invalide")
            Behaviors.same
        }

      case RemoveFromBatch(id, n, reply) =>
        stock.get(id) match {
          case Some(b) if n > 0 && n <= b.quantity =>
            val updated = b.copy(quantity = b.quantity - n)
            reply ! BatchUpdated(updated)
            running(stock.updated(id, updated), history :+ movement(b, n, "REMOVE"))
          case _ =>
            reply ! BatchRejected("Lot absent ou stock insuffisant")
            Behaviors.same
        }

      case FindBatch(id, reply) =>
        reply ! stock.get(id)
        Behaviors.same
      case GetAllBatches(reply) =>
        reply ! stock.values.toVector.sortBy(_.batchId)
        Behaviors.same
      case GetAllStock(reply) =>
        reply ! stock.values.toVector.groupBy(_.medicationId).map {
          case (id, batches) => id -> batches.map(_.quantity).sum
        }
        Behaviors.same
      case GetExpirationAlerts(today, days, reply) =>
        reply ! stock.values.filter(b => b.quantity > 0 &&
          (b.isExpired(today) || b.isExpiringSoon(today, days.max(0)))).toVector.sortBy(_.expirationDate.toEpochDay)
        Behaviors.same
      case GetHistory(reply) =>
        reply ! history
        Behaviors.same
    }
}
