
package smartstock

import java.time.LocalDate

case class ScannedBox(
  gtin: String,
  serial: String,
  lot: String,
  expiration: LocalDate
) {
  /** Returns the inventory key formed from the GTIN and lot. */
  def batchId: String = s"$gtin-$lot"
  /** Returns the GTIN and serial pair used to identify an individual box. */
  def serialKey: (String, String) = (gtin, serial)
}

object ScannedBox {

  /** Reads the box identifiers and expiration from the Web scan payload.
    * @param json Payload containing the GTIN, serial, lot and ISO expiration date.
    * @return The box described by the payload.
    * @throws java.time.format.DateTimeParseException If the expiration date cannot be parsed.
    */
  def fromJson(json: ujson.Value): ScannedBox =
    ScannedBox(
      json("gtin").str,
      json("serial").str,
      json("lot").str,
      LocalDate.parse(json("expiration").str)
    )
}
