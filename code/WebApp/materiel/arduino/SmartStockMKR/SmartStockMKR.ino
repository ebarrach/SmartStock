#include <WiFiNINA.h>
#include <PubSubClient.h>
#include <HX711.h>
#include "arduino_secrets.h"

const char WIFI_SSID[] = SECRET_WIFI_SSID;
const char WIFI_PASS[] = SECRET_WIFI_PASS;
const char MQTT_HOST[] = SECRET_MQTT_HOST;
const int MQTT_PORT = 1883;
const char MQTT_USER[] = SECRET_MQTT_USER;
const char MQTT_PASS[] = SECRET_MQTT_PASS;
const char MQTT_TOPIC[] = "smartstock/events";
const int HX_DT = 2;
const int HX_SCK = 3;
const int REED_PIN = 5;
const int REED_OUVERT = HIGH;

const int SENS_POIDS = 1;

const long SEUIL_MOUVEMENT = 500;
const long TOLERANCE_STABLE = 400;
const unsigned long TEMPS_STABLE = 500;

const unsigned long INTERVALLE_PORTE = 1000;

// ==================== OBJETS ====================

HX711 balance;
WiFiClient wifi;
PubSubClient mqtt(wifi);

// ==================== VARIABLES POIDS ====================

long reference = 0;
bool referencePrete = false;

long sommeInitiale = 0;
int compteInitial = 0;

long mesures[8];
int position = 0;
int compte = 0;

bool candidat = false;
long valeurCandidate = 0;
unsigned long debutStable = 0;

unsigned long dernierAffichage = 0;

// ==================== VARIABLES RESEAU ====================

unsigned long wifiEssai = 0;
unsigned long mqttEssai = 0;

// ==================== VARIABLES PORTE ====================

int reedBrut = HIGH;
int reedStable = HIGH;

unsigned long reedChangement = 0;
unsigned long dernierEnvoiPorte = 0;

// ==================== PUBLICATION MQTT ====================

/**
 * Publishes one Web firmware event to MQTT when connected.
 * @param payload Null-terminated JSON message to publish.
 */
void publier(const char* payload) {

  if (mqtt.connected() &&
      mqtt.publish(MQTT_TOPIC, payload)) {

    Serial.print("[MQTT] ");
    Serial.println(payload);

  } else {

    Serial.println("[MQTT] Publication impossible");
  }
}

// ==================== ENVOI PORTE ====================

/**
 * Publishes the current debounced door state.
 */
void envoyerPorte() {

  // HIGH = fermee
  // LOW  = ouverte

  const char* etat =
    reedStable == REED_OUVERT ? "closed" : "open";

  char json[140];

  snprintf(
    json,
    sizeof(json),
    "{\"sensor\":\"door\",\"value\":\"%s\",\"source\":\"arduino-mkr\"}",
    etat
  );

  publier(json);
}

// ==================== LECTURE PORTE ====================

/**
 * Debounces the reed-switch input and reports a stable door transition.
 */
void lirePorte() {

  int lecture = digitalRead(REED_PIN);
  unsigned long now = millis();

  if (lecture != reedBrut) {

    reedBrut = lecture;
    reedChangement = now;
  }

  // Detection du changement apres 70 ms

  if (reedBrut != reedStable &&
      now - reedChangement >= 70) {

    reedStable = reedBrut;

    if (mqtt.connected()) {
      envoyerPorte();
      dernierEnvoiPorte = now;
    }
  }

  // Synchronisation automatique chaque seconde

  if (mqtt.connected() &&
      now - dernierEnvoiPorte >= INTERVALLE_PORTE) {

    envoyerPorte();
    dernierEnvoiPorte = now;
  }
}

// ==================== ENVOI POIDS ====================

/**
 * Publishes a Web stock movement observation in raw HX711 units.
 * @param direction Entry or exit inferred from the raw change.
 * @param valeur Current raw reading.
 * @param difference Signed change in raw counts.
 */
void envoyerPoids(
  const char* direction,
  long valeur,
  long difference
) {

  char json[200];

  snprintf(
    json,
    sizeof(json),
    "{\"sensor\":\"weight\",\"event\":\"%s\",\"value\":%ld,\"delta\":%ld,\"unit\":\"raw\",\"source\":\"arduino-mkr\"}",
    direction,
    valeur,
    difference
  );

  publier(json);
}

// ==================== LECTURE POIDS ====================

/**
 * Reads the available HX711 sample, updates the baseline and reports a movement.
 */
void lirePoids() {

  // Ne bloque plus la detection de la porte

  if (!balance.is_ready()) {
    return;
  }

  long valeur = balance.read();

  // Initialisation non bloquante de la reference

  if (!referencePrete) {

    sommeInitiale += valeur;
    compteInitial++;

    if (compteInitial >= 12) {

      reference = sommeInitiale / compteInitial;
      referencePrete = true;

      Serial.print("[HX711] Reference = ");
      Serial.println(reference);

      if (mqtt.connected()) {
        envoyerPoids("sync", reference, 0);
      }
    }

    return;
  }

  // Moyenne glissante sur 8 mesures

  mesures[position] = valeur;

  position = (position + 1) % 8;

  if (compte < 8) {
    compte++;
  }

  if (compte < 8) {
    return;
  }

  long minimum = mesures[0];
  long maximum = mesures[0];
  long somme = 0;

  for (int i = 0; i < 8; i++) {

    if (mesures[i] < minimum) {
      minimum = mesures[i];
    }

    if (mesures[i] > maximum) {
      maximum = mesures[i];
    }

    somme += mesures[i];
  }

  long moyenne = somme / 8;

  bool stable =
    maximum - minimum <= TOLERANCE_STABLE;

  long difference =
    (moyenne - reference) * SENS_POIDS;

  unsigned long now = millis();

  // Detection ajout / retrait

  if (stable &&
      labs(difference) >= SEUIL_MOUVEMENT) {

    if (!candidat ||
        labs(moyenne - valeurCandidate) >
        TOLERANCE_STABLE) {

      candidat = true;
      valeurCandidate = moyenne;
      debutStable = now;
    }

    if (now - debutStable >= TEMPS_STABLE) {

      envoyerPoids(
        difference > 0 ? "entry" : "exit",
        moyenne,
        difference
      );

      reference = moyenne;
      candidat = false;
    }

  } else {

    candidat = false;
  }

  // Affichage dans le moniteur serie

  if (now - dernierAffichage >= 1000) {

    dernierAffichage = now;

    Serial.print("[POIDS] ");
    Serial.print(valeur);

    Serial.print(" | Reference ");
    Serial.println(reference);
  }
}

// ==================== CONNEXION ====================

/**
 * Restores the Web firmware Wi-Fi and MQTT connections as needed.
 */
void connecter() {

  unsigned long now = millis();

  // Reconnexion Wi-Fi

  if (WiFi.status() != WL_CONNECTED) {

    if (mqtt.connected()) {
      mqtt.disconnect();
    }

    if (wifiEssai == 0 ||
        now - wifiEssai >= 5000) {

      wifiEssai = now;

      Serial.println("[WIFI] Reconnexion...");

      WiFi.begin(WIFI_SSID, WIFI_PASS);
    }

    return;
  }

  // Reconnexion MQTT

  if (!mqtt.connected()) {

    if (mqttEssai == 0 ||
        now - mqttEssai >= 2000) {

      mqttEssai = now;

      Serial.println("[MQTT] Reconnexion...");

      if (mqtt.connect(
            "smartstock-mkr-weight",
            MQTT_USER,
            MQTT_PASS
          )) {

        Serial.println("[MQTT] Connecte");

        publier(
          "{\"sensor\":\"sensor_status\",\"name\":\"arduino_wifi\",\"status\":\"connected\"}"
        );

        // Synchronisation immediate de la porte

        reedBrut = digitalRead(REED_PIN);
        reedStable = reedBrut;

        envoyerPorte();

        dernierEnvoiPorte = millis();

        // Synchronisation du poids

        if (referencePrete && balance.is_ready()) {

          long poidsActuel = balance.read();

          envoyerPoids("sync", poidsActuel, 0);
        }

      } else {

        Serial.print("[MQTT] Echec : ");
        Serial.println(mqtt.state());
      }
    }

    return;
  }

  mqtt.loop();
}

// ==================== SETUP ====================

/**
 * Initializes Web firmware diagnostics, the reed switch, the scale and MQTT.
 */
void setup() {

  Serial.begin(115200);

  pinMode(REED_PIN, INPUT_PULLUP);

  reedBrut = digitalRead(REED_PIN);
  reedStable = reedBrut;

  balance.begin(HX_DT, HX_SCK);

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(256);

  Serial.println(
    "SMARTSTOCK - POIDS + REED + MQTT"
  );
}

// ==================== LOOP ====================

/**
 * Maintains connections and polls the Web firmware sensors in each iteration.
 */
void loop() {

  connecter();

  lirePorte();

  lirePoids();

  delay(10);
}