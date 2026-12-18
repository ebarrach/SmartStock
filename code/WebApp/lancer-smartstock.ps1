[CmdletBinding()]
param(
    [string]$RaspberryIP,
    [switch]$Lan,
    [switch]$Recompiler
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$launcher = Join-Path $root 'scripts\launcher.mjs'

try {
    $node = Get-Command node.exe -ErrorAction Stop
    $null = Get-Command java.exe -ErrorAction Stop
} catch {
    Write-Error 'Java (JDK 21 conseille) et Node.js 20+ doivent etre installes et disponibles dans le PATH.'
    exit 1
}
if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) {
    Write-Error 'Archive incomplete : extraire tout le ZIP avant de lancer SmartStock.'
    exit 1
}
# Option de developpement : recompilation des sources si elles ont ete modifiees.
# Les dependances embarquees doivent rester celles du build.sbt fourni.
if ($Recompiler) {
    $null = Get-Command sbt -ErrorAction Stop
    $scala = Join-Path $root 'scala'
    Push-Location -LiteralPath $scala
    try {
        & sbt 'package'
        if ($LASTEXITCODE -ne 0) { throw 'Echec de la compilation Scala.' }
        $jar = Join-Path $scala 'target\scala-2.13\smartstock_2.13-0.1.0.jar'
        if (-not (Test-Path -LiteralPath $jar -PathType Leaf)) { throw 'JAR compile introuvable.' }
        Copy-Item -LiteralPath $jar -Destination (Join-Path $scala 'runtime\smartstock_2.13-0.1.0.jar') -Force
    } finally { Pop-Location }
}
if ([string]::IsNullOrWhiteSpace($RaspberryIP)) {
    $RaspberryIP = Read-Host 'IP du Raspberry Pi ou nom .local (Entree = raspberrypi.local)'
    if ([string]::IsNullOrWhiteSpace($RaspberryIP)) { $RaspberryIP = 'raspberrypi.local' }
}
$RaspberryIP = $RaspberryIP.Trim()

# Le mot de passe n'est ni affiche, ni passe en argument, ni enregistre sur disque.
$oldPassword = $env:SMARTSTOCK_MQTT_PASSWORD
try {
    if ([string]::IsNullOrEmpty($env:SMARTSTOCK_MQTT_PASSWORD)) {
        $secret = Read-Host 'Mot de passe MQTT' -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
        try { $env:SMARTSTOCK_MQTT_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
    }
    if ([string]::IsNullOrEmpty($env:SMARTSTOCK_MQTT_PASSWORD)) {
        throw 'Mot de passe MQTT vide.'
    }
    $arguments = @($launcher, "--raspberry=$RaspberryIP")
    if ($Lan) { $arguments += '--lan' }
    & $node.Source @arguments
    $code = $LASTEXITCODE
} finally {
    if ($null -eq $oldPassword) {
        Remove-Item Env:SMARTSTOCK_MQTT_PASSWORD -ErrorAction SilentlyContinue
    } else {
        $env:SMARTSTOCK_MQTT_PASSWORD = $oldPassword
    }
}
exit $code
