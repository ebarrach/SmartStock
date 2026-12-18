package smartstock.actors

import akka.actor.typed.{ActorRef, Behavior}
import akka.actor.typed.scaladsl.Behaviors
import smartstock.ScannedBox
import smartstock.model.MedicationBatch
import scala.concurrent.duration._

object StockWorkflowActor {

  sealed trait Command

  case class Scan(box: ScannedBox) extends Command
  case class WeightMovement(direction: String) extends Command

  private case object ScanExpired extends Command
  private case class BatchFound(batch: Option[MedicationBatch]) extends Command
  private case class BatchDone(result: BatchActor.BatchResult) extends Command

  private case class Operation(box: ScannedBox, entry: Boolean)

  /**
   * Starts the Web workflow that pairs a scan with a weight movement.
   * @param batches Actor queried and updated for confirmed stock operations.
   * @return The workflow behavior with its adapters and timers.
   */
  def apply(batches: ActorRef[BatchActor.Command]): Behavior[Command] =
    Behaviors.setup { context =>
      Behaviors.withTimers { timers =>

        val foundReply =
          context.messageAdapter[Option[MedicationBatch]](BatchFound.apply)

        val doneReply =
          context.messageAdapter[BatchActor.BatchResult](BatchDone.apply)

        /**
         * Starts a Web stock operation after checking the serial against its direction.
         * @param box Scanned unit to match to a lot.
         * @param direction Entry or exit reported by weight.
         * @param serials Medication and serial pairs currently present.
         * @return The next workflow behavior after a lookup or refusal.
         */
        def startOperation(
          box: ScannedBox,
          direction: String,
          serials: Set[(String, String)]
        ): Behavior[Command] = {

          timers.cancel(ScanExpired)

          val entry = direction == "entry"

          if (serials.contains(box.serialKey) == entry) {

            context.log.warn(
              s"Operation refusee : $direction - ${box.serialKey}"
            )

            running(None, None, None, serials)

          } else {

            batches ! BatchActor.FindBatch(box.batchId, foundReply)

            running(
              None,
              None,
              Some(Operation(box, entry)),
              serials
            )
          }
        }

        /**
         * Handles incoming scans, weight movements, timeouts and batch replies.
         * @param scan Scan awaiting a matching weight movement.
         * @param pendingMovement Weight direction awaiting a matching scan.
         * @param operation Stock operation awaiting a batch reply.
         * @param serials Medication and serial pairs currently present.
         * @return The handler carrying the current correlation state.
         */
        def running(
          scan: Option[ScannedBox],
          pendingMovement: Option[String],
          operation: Option[Operation],
          serials: Set[(String, String)]
        ): Behavior[Command] = Behaviors.receiveMessage {

          // SCAN DATAMATRIX
          case Scan(box) if operation.isEmpty =>

            pendingMovement match {

              // Le poids a deja change
              case Some(direction) =>

                context.log.info(
                  "Scan recu apres le mouvement du poids"
                )

                startOperation(box, direction, serials)

              // Attendre le mouvement du poids
              case None =>

                timers.startSingleTimer(
                  ScanExpired,
                  90.seconds
                )

                context.log.info(
                  "Scan recu : attente du mouvement du poids"
                )

                running(Some(box), None, None, serials)
            }

          // MOUVEMENT DU POIDS
          case WeightMovement(direction)
              if operation.isEmpty &&
                (direction == "entry" || direction == "exit") =>

            scan match {

              // Le medicament a deja ete scanne
              case Some(box) =>

                context.log.info(
                  "Mouvement recu apres le scan"
                )

                startOperation(box, direction, serials)

              // Attendre le scan du medicament
              case None =>

                timers.startSingleTimer(
                  ScanExpired,
                  90.seconds
                )

                context.log.info(
                  s"Mouvement $direction recu : attente du scan"
                )

                running(None, Some(direction), None, serials)
            }

          // RECHERCHE DU LOT
          case BatchFound(found) if operation.nonEmpty =>

            val op = operation.get

            found match {

              case Some(b)
                  if b.medicationId != op.box.gtin ||
                    b.expirationDate != op.box.expiration =>

                running(None, None, None, serials)

              case None if op.entry =>

                batches ! BatchActor.AddBatch(
                  MedicationBatch(
                    op.box.batchId,
                    op.box.gtin,
                    1,
                    op.box.expiration
                  ),
                  doneReply
                )

                Behaviors.same

              case Some(_) if op.entry =>

                batches ! BatchActor.AddToBatch(
                  op.box.batchId,
                  1,
                  doneReply
                )

                Behaviors.same

              case Some(_) =>

                batches ! BatchActor.RemoveFromBatch(
                  op.box.batchId,
                  1,
                  doneReply
                )

                Behaviors.same

              case None =>

                running(None, None, None, serials)
            }

          // RESULTAT DE L'OPERATION
          case BatchDone(result) if operation.nonEmpty =>

            val op = operation.get

            val success = result match {
              case _: BatchActor.BatchAdded   => true
              case _: BatchActor.BatchUpdated => true
              case _                          => false
            }

            val next =
              if (!success) serials
              else if (op.entry)
                serials + op.box.serialKey
              else
                serials - op.box.serialKey

            if (success) {
              context.log.info(
                s"Operation confirmee : ${op.box.serialKey}"
              )
            } else {
              context.log.warn("Operation echouee")
            }

            running(None, None, None, next)

          // EXPIRATION APRES 90 SECONDES
          case ScanExpired if operation.isEmpty =>

            context.log.warn(
              "Delai expire : scan ou mouvement manquant"
            )

            running(None, None, None, serials)

          case _ => Behaviors.same
        }

        running(None, None, None, Set.empty)
      }
    }
}