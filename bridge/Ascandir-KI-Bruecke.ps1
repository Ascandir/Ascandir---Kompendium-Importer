# Ascandir KI-Bruecke
# Leitet Anfragen von Foundry (Browser/Client) an eine lokale KI weiter (Strata, LM Studio, Ollama, Stable Diffusion)
# und erlaubt dabei den Zugriff aus dem Browser (CORS + Zugriff aufs lokale Netzwerk).
# Laeuft nur auf diesem PC (localhost), braucht keine Installation und keine Admin-Rechte.
param(
  [int]$Port = 8090,
  [string]$Target = "http://127.0.0.1:8080"
)

$Host.UI.RawUI.WindowTitle = "Ascandir KI-Bruecke  (localhost:$Port -> $Target)"
Add-Type -AssemblyName System.Net.Http

$handler = New-Object System.Net.Http.HttpClientHandler
$client = New-Object System.Net.Http.HttpClient($handler)
$client.Timeout = [TimeSpan]::FromMinutes(30)

# Strata-Schluessel automatisch holen (dann muss in Foundry keiner eingetragen werden)
$StrataKey = $null
try {
  $out = & strata launch --show-key 2>&1 | Out-String
  $m = [regex]::Match($out, '(?i)key[^:=\r\n]*[:=]\s*"?([A-Za-z0-9_\-\.]{8,})')
  if ($m.Success) { $StrataKey = $m.Groups[1].Value }
  else { $toks = [regex]::Matches($out, '[A-Za-z0-9_\-]{20,}'); if ($toks.Count -gt 0) { $StrataKey = $toks[$toks.Count - 1].Value } }
} catch { }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() }
catch {
  Write-Host ""
  Write-Host "  Port $Port ist schon belegt (laeuft die Bruecke schon?)." -ForegroundColor Red
  Write-Host "  Fehler: $($_.Exception.Message)"
  Read-Host "  Enter zum Schliessen"
  exit 1
}

Write-Host ""
Write-Host "  ===============================================" -ForegroundColor DarkYellow
Write-Host "   Ascandir KI-Bruecke laeuft" -ForegroundColor Yellow
Write-Host "  ===============================================" -ForegroundColor DarkYellow
Write-Host "   In Foundry als Adresse eintragen:  http://localhost:$Port/v1" -ForegroundColor Green
Write-Host "   Weiter an:                         $Target"
if ($StrataKey) { Write-Host "   Strata-Schluessel:                 automatisch ($($StrataKey.Substring(0,4))...)" }
Write-Host "   Beenden: dieses Fenster schliessen."
Write-Host ""

function Set-Cors($req, $res) {
  $origin = $req.Headers["Origin"]
  if (-not $origin) { $origin = "*" }
  $res.AddHeader("Access-Control-Allow-Origin", $origin)
  $res.AddHeader("Vary", "Origin")
  $res.AddHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
  $h = $req.Headers["Access-Control-Request-Headers"]
  if (-not $h) { $h = "Authorization, Content-Type" }
  $res.AddHeader("Access-Control-Allow-Headers", $h)
  $res.AddHeader("Access-Control-Allow-Private-Network", "true")
  $res.AddHeader("Access-Control-Max-Age", "600")
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    Set-Cors $req $res
    if ($req.HttpMethod -eq "OPTIONS") {
      $res.StatusCode = 204
    }
    else {
      $url = $Target.TrimEnd('/') + $req.Url.PathAndQuery
      $body = $null
      $ct = "application/json"
      if ($req.HasEntityBody) {
        $sr = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $body = $sr.ReadToEnd()
        if ($req.ContentType) { $ct = ($req.ContentType -split ";")[0] }
      }
      $auth = $req.Headers["Authorization"]
      if (-not $auth -or $auth -eq "Bearer " -or $auth -eq "Bearer") { if ($StrataKey) { $auth = "Bearer $StrataKey" } }
      $sw = [System.Diagnostics.Stopwatch]::StartNew()
      # Bei Verbindungsfehlern (KI startet neu / laedt Modell) bis zu 6x im Abstand von 10 s erneut versuchen
      $r = $null
      for ($try = 1; $try -le 6 -and -not $r; $try++) {
        $msg = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod($req.HttpMethod)), $url)
        if ($null -ne $body) { $msg.Content = New-Object System.Net.Http.StringContent($body, [System.Text.Encoding]::UTF8, $ct) }
        if ($auth) { [void]$msg.Headers.TryAddWithoutValidation("Authorization", $auth) }
        try { $r = $client.SendAsync($msg).GetAwaiter().GetResult() }
        catch {
          $e = $_.Exception; $why = $e.Message
          while ($e.InnerException) { $e = $e.InnerException; $why = $why + " | " + $e.Message }
          if ($try -ge 6 -or $why -match "canceled|abgebrochen|Timeout") { throw }
          Write-Host ("  {0}  KI nicht erreichbar ({1}) - neuer Versuch {2}/5 in 10 s" -f (Get-Date -Format "HH:mm:ss"), $why, $try) -ForegroundColor Yellow
          Start-Sleep -Seconds 10
        }
      }
      $bytes = $r.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
      $res.StatusCode = [int]$r.StatusCode
      if ($r.Content.Headers.ContentType) { $res.ContentType = $r.Content.Headers.ContentType.ToString() }
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
      $color = "Gray"; if ([int]$r.StatusCode -ge 400) { $color = "Red" }
      Write-Host ("  {0}  {1} {2}  ->  {3}  ({4} s)" -f (Get-Date -Format "HH:mm:ss"), $req.HttpMethod, $req.Url.AbsolutePath, [int]$r.StatusCode, [int]$sw.Elapsed.TotalSeconds) -ForegroundColor $color
      if ([int]$r.StatusCode -ge 400) { $t = [System.Text.Encoding]::UTF8.GetString($bytes); if ($t.Length -gt 300) { $t = $t.Substring(0, 300) }; Write-Host "     Antwort der KI: $t" -ForegroundColor DarkRed }
    }
  }
  catch {
    $e = $_.Exception; $err = $e.Message
    while ($e.InnerException) { $e = $e.InnerException; $err = $err + " | " + $e.Message }
    Write-Host ("  {0}  Fehler: {1}" -f (Get-Date -Format "HH:mm:ss"), $err) -ForegroundColor Red
    Write-Host "     -> Laeuft Strata noch? (Strata-Fenster pruefen: abgestuerzt, Speicher voll, Modell entladen?)" -ForegroundColor DarkRed
    try {
      $res.StatusCode = 502
      $b = [System.Text.Encoding]::UTF8.GetBytes('{"error":{"message":"KI-Bruecke: ' + ($err -replace '"', "'") + ' - laeuft die KI unter ' + $Target + '?"}}')
      $res.ContentType = "application/json"
      $res.OutputStream.Write($b, 0, $b.Length)
    } catch { }
  }
  finally {
    try { $res.Close() } catch { }
  }
}
