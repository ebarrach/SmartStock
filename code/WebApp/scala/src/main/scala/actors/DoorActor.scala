package smartstock.actors

import akka.actor.typed.{ActorRef, Behavior}
import akka.actor.typed.scaladsl.Behaviors
import scala.concurrent.duration._

object DoorActor {
  sealed trait Command
  case class State(value: String) extends Command
  case class GetStatus(replyTo: ActorRef[DoorStatus]) extends Command
  private case object TooLong extends Command
  case class DoorStatus(open: Boolean, alert: Boolean, known: Boolean = true)

  /**
   * Creates the Web door monitor and its open-door timer.
   * @return The initial door behavior.
   */
  def apply(): Behavior[Command] = Behaviors.withTimers { timers =>
    /**
     * Updates door state and raises an alert when the timer expires while open.
     * @param open Whether the door is currently open.
     * @param alert Whether the open-door timer expired.
     * @param known Whether door state is available.
     * @return The command handler for the current door state.
     */
    def running(open: Boolean, alert: Boolean, known: Boolean = true): Behavior[Command] =
      Behaviors.receiveMessage {

        case State("open") if !open =>
          timers.startSingleTimer(TooLong, 60.seconds)
          running(true, false)

        case State("closed") =>
          timers.cancel(TooLong)
          running(false, false)

        case TooLong if open =>
          running(true, true)

        case GetStatus(reply) =>
          reply ! DoorStatus(open, alert, known)
          Behaviors.same

        case _ => Behaviors.same
      }

    running(false, false, false)
  }
}
