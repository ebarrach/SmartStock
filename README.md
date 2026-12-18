# SmartStock — Scala + Web

Un seul dossier, un seul lancement sur Windows. Le code Scala, les acteurs Akka,
les routes REST et le design Web fournis sont conservés. Le lanceur utilise les
JAR du dernier build présent dans l'archive `smart.zip`, avec leurs dépendances
d'exécution. La bibliothèque de scan est également incluse : aucun `npm install`
ni téléchargement de dépendances n'est nécessaire pour lancer cette version.

## 1. Prérequis

- PC Windows : Java (JDK 21 conseillé) et Node.js 20+ accessibles dans le PATH.
- Raspberry Pi allumé sur le même réseau, Mosquitto démarré sur le port 1883,
  utilisateur MQTT `smartstock_mqtt` et mot de passe correspondant.
- Pour lire les capteurs, le script Phidget doit tourner sur le Raspberry et
  l'Arduino doit être connecté au broker MQTT. **Ne pas lancer deux instances
  du script Phidget.**
- Le scan est intégré au Web : inutile de lancer l'ancien QRbot HTTP.

## 2. Démarrage

1. Si l'adresse IP du Raspberry a changé, exécuter sur **le Raspberry Pi** :

   ```bash
   hostname -I
   ```

   Repérer son IPv4 sur le réseau du PC. On peut aussi essayer le nom
   `raspberrypi.local` (Entrée au premier prompt) si le Pi porte ce nom et si la
   résolution locale fonctionne sur le réseau.

2. Extraire entièrement le ZIP. Dans le dossier **SmartStock** qui contient
   `lancer-smartstock.ps1`, ouvrir PowerShell. Exécuter :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\lancer-smartstock.ps1
   ```

   Renseigner l'IPv4 du Pi, puis le mot de passe MQTT à l'invite masquée.
   Le lanceur vérifie les ports, détecte l'IPv4 du PC utilisée pour joindre le
   Pi, démarre Scala et attend la réponse de son API. Il lance ensuite le Web
   et vérifie que le proxy répond. Attendre **SMARTSTOCK PRET**, puis ouvrir :

   **http://localhost:5173**

   Ctrl+C arrête les deux services. Ne pas lancer deux copies en même temps.

### Accès depuis un téléphone (facultatif)

Utiliser cette commande *à la place* de la commande de démarrage ci-dessus :

```powershell
powershell -ExecutionPolicy Bypass -File .\lancer-smartstock.ps1 -Lan
```

L'adresse exacte du PC est affichée par le lanceur. Le téléphone doit être sur
le même réseau privé de confiance. Si le pare-feu Windows bloque l'accès,
autoriser Node.js sur le réseau privé uniquement. Le mode normal écoute
uniquement sur le PC ; le mode LAN écoute sur toutes les interfaces IPv4.
Ne pas exposer sur Internet. Le Web n'a pas d'authentification individuelle.
La caméra directe sur téléphone exige généralement HTTPS approuvé ; en HTTP,
utiliser le bouton Photo / image ou la saisie manuelle.
Le lanceur standard est volontairement en HTTP local.

### Donner directement l'IP lorsque connue (facultatif)

```powershell
powershell -ExecutionPolicy Bypass -File .\lancer-smartstock.ps1 -RaspberryIP 192.168.1.50
```

Remplacer l'exemple par l'adresse réelle. Le mot de passe reste demandé
à l'invite. Le token API est généré automatiquement à chaque lancement et
reste côté serveur ; le navigateur n'a pas besoin de le connaître.

## 3. Organisation

```text
SmartStock/
├── lancer-smartstock.ps1   # Seule commande PowerShell
├── scripts/
│   └── launcher.mjs        # Détection des IP, démarrage, vérification, arrêt
├── scala/
│   ├── build.sbt           # Projet source sbt
│   ├── project/
│   ├── src/                # Acteurs, modèles, parseur MQTT, API REST et tests
│   ├── runtime/            # JAR SmartStock + dépendances nécessaires
│   └── data/               # Anciens fichiers de données conservés
├── web/
│   ├── server.mjs          # Serveur HTTP et proxy
│   ├── public/             # Interface, scanner, historique, inventaire
│   ├── vendor/             # Scanner html5-qrcode et licence
│   ├── data/               # Noms des médicaments
│   ├── tests/
│   └── package.json
├── materiel/
│   ├── raspberry/          # Phidget + ancien QRbot en référence
│   └── arduino/            # Sketch MKR d'origine
└── tests/
    └── integration-launcher.mjs
```

**Architecture :** capteurs → broker MQTT du Pi → Scala/Akka sur PC
→ API REST locale (127.0.0.1:18119) → proxy Web (port 5173).
Le navigateur utilise le proxy, sans adresse IP du Raspberry inscrite dans le
frontend. Le Pi publie localement vers Mosquitto. Le PC n'allume pas à distance
les programmes du Raspberry ou de l'Arduino.

## 4. Attention aux adresses IP de l'Arduino

Le sketch Arduino fourni dans `materiel/arduino/SmartStockMKR` possède une
variable `MQTT_HOST` contenant une ancienne IP fixe. Si l'IP du Raspberry
change, l'Arduino peut perdre sa connexion même si le Web et Scala démarrent
correctement. Mettre à jour cette variable et téléverser le sketch, ou réserver
une IP stable au Raspberry via le routeur lorsque c'est possible. Ne pas
modifier le firmware si la connexion fonctionne déjà.

Le script Phidget utilise `127.0.0.1` car il est exécuté sur le même Pi que
Mosquitto. Il n'a pas besoin de modification lors d'un changement d'IP du Pi.

Si le Phidget indique « device is in use », arrêter le script présent avec
Ctrl+C, puis vérifier les autres instances sur le Raspberry :

```bash
pgrep -af 'smartstock_phidget_mqtt.py'
```

Arrêter uniquement l'instance doublon avec `kill PID` (remplacer PID par le
numéro affiché). Fermer aussi le Phidget Control Panel s'il utilise le capteur,
puis relancer une seule instance du script.

## 5. Conserver les données et le comportement existants

La version Scala fournie garde son inventaire, ses mouvements et ses numéros
de série **en mémoire**. Les trois fichiers JSON d'origine de `scala/data/`
sont conservés, mais la logique actuelle ne les relit pas au démarrage.
Le catalogue des noms côté Web (`web/data/medication-names.json`) est persistant.
Le scan est confirmé par le code 202 de l'API ; l'ajout ou le retrait métier
est effectué lorsque le mouvement de poids correspondant est reçu (dans les
90 secondes prévues par le code). Vérifier l'inventaire et l'historique.

Il s'agit du prototype fourni, pas d'un dispositif médical opérationnel. Les
alertes dépendent des capteurs et des événements réellement reçus.

## 6. Modifier le code Scala (facultatif)

Le lancement normal utilise le JAR embarqué pour éviter une compilation au
démarrage. Pour incorporer une modification des fichiers `.scala`, avec **les
mêmes versions de dépendances** et sbt installé, utiliser :

```powershell
powershell -ExecutionPolicy Bypass -File .\lancer-smartstock.ps1 -Recompiler
```

Cette option arrête le lancement en cas d'échec de compilation et remplace le
JAR seulement après une compilation réussie. Si les dépendances de
`build.sbt` sont modifiées, il faut aussi actualiser les JAR correspondants
dans `scala/runtime/`. L'ancien projet source et les tests sont conservés.

## 7. Tests

Le test Web se lance depuis `web/` avec `npm test` (aucune installation
nécessaire). Le test de démarrage intégré simule un broker MQTT sur loopback,
lance les vrais JAR Scala et le Web et vérifie le parcours de scan, un événement
de poids, l'historique et l'arrêt. Depuis le dossier racine, sur un PC sans
services SmartStock déjà actifs :

```powershell
node .\tests\integration-launcher.mjs
```

Le test intégré utilise un catalogue temporaire. Il ne contacte aucun capteur
physique. Le lanceur Node et le serveur Java ont été testés sur Linux ; le
wrapper PowerShell est destiné à Windows et n'a pas été exécuté sur le PC
de l'utilisateur.
