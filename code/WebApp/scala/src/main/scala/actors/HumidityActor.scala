package smartstock.actors

import akka.actor.typed.{ActorRef, Behavior}
import akka.actor.typed.scaladsl.Behaviors


object HumidityActor {
  sealed trait Command
  sealed trait HumidityResult
  case class HumidityNormal(value: Double) extends HumidityResult
  case class HumidityAlert(value: Double, message: String) extends HumidityResult
  case class SensorFailure(message: String) extends HumidityResult
  case class MeasureHumidity(value: Double, replyTo: ActorRef[HumidityResult]) extends Command
  case class GetStatus(replyTo: ActorRef[Option[HumidityResult]]) extends Command

  /**
   * Creates the Web humidity monitor before the first measurement.
   * @return The initial humidity behavior.
   */
  def apply(): Behavior[Command] = running(None)

  /**
   * Classifies humidity readings and answers queries for the latest result.
   * @param latest Most recent humidity result, when available.
   * @return The command handler carrying the latest classification.
   */
  private def running(latest: Option[HumidityResult]): Behavior[Command] =
    Behaviors.receiveMessage {
      case MeasureHumidity(v, reply) =>
        val result: HumidityResult =
          if (v.isNaN || v.isInfinity || v < 0 || v > 100) SensorFailure("Humidite invalide")
          else if (v < 40.0) HumidityAlert(v, "Humidite trop basse")
          else if (v > 60.0) HumidityAlert(v, "Humidite trop elevee")
          else HumidityNormal(v)
        reply ! result
        running(Some(result))
      case GetStatus(reply) =>
        reply ! latest
        Behaviors.same
    }
}
