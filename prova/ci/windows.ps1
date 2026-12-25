# Roda as provas do app no Windows do GitHub e fotografa a tela.
# Uso: windows.ps1 -Programa caminho.exe -Saida pasta
param([string]$Programa, [string]$Saida)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Saida | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function Capturar($nome) {
  $t = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object System.Drawing.Bitmap $t.Width, $t.Height
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.CopyFromScreen($t.Location, [System.Drawing.Point]::Empty, $t.Size)
  $b.Save((Join-Path $Saida "$nome.png"))
  $g.Dispose(); $b.Dispose()
}

function Memoria($abas) {
  $p = Get-Process msedgewebview2, quati-prova -ErrorAction SilentlyContinue
  $mb = [math]::Round(($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)
  "Memória com $abas aba(s): **$mb MB** em $($p.Count) processos"
}

$paginas = Join-Path $PSScriptRoot '..\paginas-teste\paginas-locais'
$servidor = Start-Process python -ArgumentList '-m', 'http.server', '8099', '--bind', '127.0.0.1', '--directory', $paginas -PassThru -WindowStyle Hidden
$obrigatorias = (Get-Content (Join-Path $PSScriptRoot 'obrigatorias.json') -Raw -Encoding utf8 | ConvertFrom-Json).windows
$vistas = @{}
$log = Join-Path $Saida 'provas.log'
New-Item -ItemType File -Force $log | Out-Null
$env:QUATI_PROVA_LOG = $log
$env:QUATI_PROVA_AUTO = '1'
$app = Start-Process $Programa -PassThru

$linhas = @(); $lidas = 0; $falhas = 0; $fim = $false; $limite = (Get-Date).AddMinutes(8)
$resumo = @('## Windows', '', '| | Prova | Detalhe |', '|---|---|---|'); $memorias = @()
while (-not $fim -and (Get-Date) -lt $limite) {
  Start-Sleep -Milliseconds 300
  $linhas = @(Get-Content $log -Encoding utf8)
  while ($lidas -lt $linhas.Count) {
    $tipo, $resto = $linhas[$lidas] -split ' ', 2
    $lidas++
    switch -Wildcard ($tipo) {
      'CAPTURA' { Start-Sleep -Milliseconds 700; Capturar $resto }
      'MEMORIA' { $memorias += Memoria $resto }
      'HOSTIL*' { $resto | Out-File (Join-Path $Saida "$($tipo.ToLower()).json") -Encoding utf8 }
      'PROVA' {
        $r = $resto | ConvertFrom-Json
        $vistas[$r.nome] = $r.ok
        $marca = if ($r.ok -eq $true) { '✅' } elseif ($r.ok -eq $false) { $falhas++; '❌' } else { '➖' }
        $resumo += "| $marca | $($r.nome) | $($r.detalhe -replace '\|', '/') |"
        Write-Host "$marca $($r.nome) | $($r.detalhe)"
      }
      'FIM' { $fim = $true }
    }
  }
  if ($app.HasExited) { break }
}
if (-not $fim) {
  $falhas++
  $resumo += "| ❌ | As provas chegaram ao fim | o app parou no meio (fechou: $($app.HasExited)) |"
  Capturar 'erro-parou'
}
# Prova que "não deu", ou que nem rodou, não pode virar aprovação.
foreach ($nome in $obrigatorias) {
  if ($vistas[$nome] -eq $true -or $vistas[$nome] -eq $false) { continue }
  $falhas++
  $resumo += "| ❌ | Obrigatória sem resultado: $nome | não rodou ou não deu para testar |"
}
$resumo += ''; $resumo += $memorias
# O próprio computador do GitHub pode atender em http://*.localhost, e isso confunde a página hostil.
$porta = Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
$quem = if ($porta) { (Get-Process -Id $porta.OwningProcess).ProcessName } else { 'ninguém' }
$resumo += "Porta 80 deste computador: $quem"
$resumo | Out-File (Join-Path $Saida 'resumo.md') -Encoding utf8
$resumo | Write-Host
if (-not $app.HasExited) { Stop-Process $app -Force }
Stop-Process $servidor -Force
if ($falhas) { exit 1 }
