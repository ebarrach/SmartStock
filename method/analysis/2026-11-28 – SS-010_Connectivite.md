# SS-010 — Raspberry Pi et simulateur de capteurs

SmartStock — Université de Namur | Compte rendu du 28 novembre 2026

## 1. Objectif et périmètre

La tâche SS-010 consiste à préparer le Raspberry Pi, créer un émetteur simulé conforme au protocole de transport et vérifier son démarrage automatique ainsi que ses journaux. Nous avons également raccordé les trois capteurs physiques de l’armoire et vérifié leur réception simultanée sur MQTT. Le moteur Scala/Akka est développé par un autre membre de l’équipe, qui en assure la finalisation.

## 2. SS-010.1 — Environnement Raspberry Pi

| Élément | Configuration vérifiée |
|---|---|
| Carte | Raspberry Pi 3 Model B Rev 1.2 |
| Système | Debian GNU/Linux 13.7, aarch64 |
| Python | 3.13.5 |
| Accès | SSH, hostname `SmartStock` |
| Broker | Mosquitto, port 1883, authentification obligatoire |
| Topic | `smartstock/events` |
| Compte MQTT | `smartstock_mqtt` |
| Capteurs | Arduino MKR WiFi 1010, HX711, reed, Phidget USB/VINT |

Le broker est installé et actif. Les clients locaux utilisent `127.0.0.1` ; l’Arduino utilise l’adresse réseau du Pi. Le script Phidget est exécuté dans `~/smartstock/.venv` avec Phidget22 et Paho MQTT. Le hub VINT et les canaux température/humidité ont été détectés.

### Architecture

```text
Reed + HX711 --> Arduino MKR WiFi 1010 -- Wi-Fi/MQTT --+
Phidget ------> Raspberry Pi / Python ----- MQTT ----+--> Mosquitto
Simulateur (mode test) -------------------- MQTT ----+
                                                        |
                                        Gateway Python / SQLite
                                                        |
                                            HTTP /api/v1/events
                                                        |
                                               Scala/Akka -> App
```

La réception jusqu’à Mosquitto est vérifiée sur le matériel. Le raccordement Gateway–Scala correspond à l’architecture logicielle de l’équipe, distincte des essais SS-010.

## 3. SS-010.2 — Simulateur MQTT

Répertoire : `~/smartstock-simulator/`, indépendant des scripts de l’équipe.

| Fichier | Fonction |
|---|---|
| `simulator.py` | Génération de température et humidité fictives |
| `envelope.schema.json` | Schéma JSON v1 |
| `publish_mqtt.py` | Validation et publication MQTT QoS 1 |
| `run_simulator.py` | Exécution périodique |
| `sequence.txt` | Persistance du compteur |

Les huit champs de l’enveloppe sont `v`, `id`, `type`, `src`, `seq`, `ts`, `corr` et `data`. Les identifiants sont des UUID v4, les dates en UTC. Deux événements ont été validés avec JSON Schema Draft 2020-12 (formats inclus), puis reçus par un abonné MQTT authentifié. Le type utilisé est `sensor.reading`, avec la source `raspberry-simulator`.

```json
{"v":1,"id":"c6c5a1f2-4c65-4c67-9e90-0c84b2a01f21","type":"sensor.reading","src":"raspberry-simulator","seq":1,"ts":"2026-11-28T16:38:53Z","corr":null,"data":{"sensor":"temperature","value":25.94,"unit":"C"}}
```

Exemple illustratif de structure, non extrait intégralement des journaux. Les valeurs du simulateur sont fictives.

## 4. SS-010.3 — Démarrage automatique et logs

Le service `/etc/systemd/system/smartstock-simulator.service` est exécuté sous `smartstock` et a été activé au démarrage. Le mot de passe est lu dans `~/.config/smartstock-simulator/mqtt_password` (permissions 600). Après un redémarrage réel, les journaux ont montré un lancement à 21:17:53 CET et les séquences 43 à 52. Deux événements sont générés par cycle, généralement espacés d’environ 11 secondes entre cycles.

```bash
systemctl status smartstock-simulator.service --no-pager
systemctl is-enabled smartstock-simulator.service
sudo journalctl -u smartstock-simulator.service -b -n 30 --no-pager
```

Le 28 novembre, le simulateur a été arrêté temporairement pour isoler les mesures physiques. Son installation est conservée.

## 5. Raccordement des capteurs physiques

### Arduino MKR WiFi 1010

Le firmware `code/arduino/SmartStockMKR/SmartStockMKR.ino` a été compilé et téléversé avec succès (40 868 octets de programme, 4 004 octets de variables globales). Moniteur série : 115200 bauds. Les paramètres Wi-Fi et MQTT sont renseignés localement dans `arduino_secrets.h`, à partir du fichier exemple, sans publier les secrets.

| Composant | Broche / borne | Raccordement |
|---|---|---|
| HX711 | DT | D2 |
| HX711 | SCK | D3 |
| HX711 | VCC / GND | Rails 3,3 V / GND |
| Reed | S | D5 |
| Reed | + / − | Rails 3,3 V / GND |
| Cellule de charge | E+ / E− | Rouge / noir |
| Cellule de charge | A+ / A− | Vert / blanc |

Les couleurs de la cellule correspondent au montage réalisé, non à une règle universelle. Les bornes B+ et B− restent inutilisées. Les deux modules partagent les rails d’alimentation de la breadboard. Le HX711 fournit des échantillons bruts ; aucune masse en grammes n’est déduite de ces essais.

### Phidget

Le hub VINT USB (serial 672157) est relié au Raspberry Pi. Le script `smartstock_phidget_mqtt.py` lit température et humidité et publie sur le même topic. Le 28 novembre, les messages `Phidget connecte`, `temperature: connected` et `humidity: connected` ont été observés.

```bash
sudo systemctl stop smartstock-simulator.service
cd ~/smartstock
source .venv/bin/activate
python smartstock_phidget_mqtt.py
```

Dans un second terminal SSH, la réception est contrôlée avec :

```bash
mosquitto_sub -h localhost -p 1883 -u smartstock_mqtt -P 'MOT_DE_PASSE' -t 'smartstock/events' -v
```

Remplacer le placeholder localement ; ne pas versionner la commande avec un secret réel.

## 6. Résultats des essais physiques — 28 novembre 2026

Pendant l’essai, nous avons rapproché et éloigné l’aimant du reed, appliqué une pression sur la cellule de charge et laissé le Phidget publier ses mesures. Le simulateur était arrêté. La capture MQTT contient des mesures thermiques horodatées de 18:09:45 à 18:09:53 UTC et des messages Arduino intercalés.

| Donnée | Résultat observé | Source MQTT |
|---|---|---|
| Température | 25,93 à 25,95 °C | `raspberry-phidget` |
| Humidité | 27,44 à 31,26 % | `raspberry-phidget` |
| Poids brut | 7 724 à 10 354 raw | `smartstock-mkr-01` |
| Porte | `open` et `closed` | `arduino-mkr` |

Extraits de messages observés (champs conservés pour Arduino) :

```json
{"sensor":"door","value":"open","source":"arduino-mkr"}
{"sensor":"weight","event":"sample","value":7724,"delta":0,"unit":"raw","source":"smartstock-mkr-01"}
```

Extrait Phidget observé :

```json
{"sensor":"temperature","value":25.94,"unit":"C","source":"raspberry-phidget","timestamp":"2026-11-28T18:09:47.403027+00:00"}
```

Les messages physiques utilisent un JSON plat, différent de l’enveloppe du simulateur. La réception simultanée des trois capteurs est confirmée ; les échantillons HX711 ne constituent pas des mouvements de stock.

## 7. Difficultés rencontrées et traitement

| Difficulté | Traitement |
|---|---|
| Connexion Wi-Fi/MQTT Arduino | Paramètres réseau et authentification renseignés dans le fichier local de secrets ; réception confirmée sur le Pi. |
| Montage HX711 | Soudure réalisée, raccordement sur breadboard et vérification de la variation des valeurs brutes. |
| Coexistence simulation et matériel | Arrêt temporaire du simulateur pour identifier les seules données physiques. |
| Évolution du contrat logiciel | Audit des scripts existants et distinction entre JSON physique, enveloppe v1 et événements métier Scala. |

Le dépôt contient `code/gateway/emitter.py` (entrée standard, enveloppe v1, POST HTTP), `code/connectivity/smartstock_queue_sim.py` (outbox SQLite, reprise et ACK) et `code/gateway/calibration.py` (conversion à partir de mesures de référence). L’audit du 24 novembre a donné 4 tests Gateway et 14 tests de file/schéma réussis ; le test de contrat OpenAPI n’a pas été exécuté faute de dépendance. Ces essais logiciels ont été réalisés dans l’environnement d’audit, non sur le Pi. L’adaptation MQTT vers cette Gateway et la consommation Scala n’ont pas été testées dans SS-010. Le collègue chargé du moteur Scala en poursuit la finalisation.

## 8. Bilan de vérification

| Vérification | Résultat |
|---|---|
| Environnement Raspberry et broker authentifié | Validé |
| Simulateur : enveloppe v1, QoS 1, réception | Validé |
| Démarrage automatique et journaux du simulateur | Validé après redémarrage |
| Reed : transitions locales et MQTT | Validé |
| HX711 : acquisition brute et MQTT | Validé |
| Phidget : température et humidité réelles | Validé |
| Réception simultanée des trois capteurs | Validé le 28/11/2026 |

Les trois sous-tâches SS-010 sont documentées et vérifiées dans leur périmètre de configuration, simulation et automatisation. La validation de l’enveloppe du simulateur est structurelle ; les essais métier et l’intégration applicative relèvent du raccordement logiciel de l’équipe.

Ne pas versionner les mots de passe, `arduino_secrets.h`, les environnements `.venv/`, les compteurs d’exécution ou les bases locales.

## Références internes

- Rapports SS-010 du 11 et du 24 novembre 2026 ; compte rendu du test de porte.
- Dépôt SmartStock develop : `README.md`, `code/arduino/`, `code/raspberry/`, `code/gateway/`, `code/connectivity/`.
- Journaux et capture de réception MQTT du 28 novembre 2026.
