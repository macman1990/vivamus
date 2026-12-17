<#
.SYNOPSIS
  Generates a private Root CA and SAN TLS certificate for Vivamus Attendance LAN HTTPS.

.DESCRIPTION
  Creates a local Root Certificate Authority ("Vivamus LAN Root CA") and signs a server
  TLS certificate containing your static LAN IP and internal hostname in SubjectAltName (SAN).
  Exports PEM certificate + private key files ready for .env (`HTTPS_CERT_PATH`, `HTTPS_KEY_PATH`,
  `HTTPS_CA_PATH`) and a .cer CA certificate to install on employee phones & PCs.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\generate-lan-cert.ps1 -LanIp "192.168.1.50" -Hostname "attendance.local"
#>

param(
  [Parameter(Mandatory = $true)]
  [string]$LanIp,

  [string]$Hostname = $env:COMPUTERNAME,

  [string]$OutDir = "D:\vivamus\certs",

  [int]$ValidDays = 1095
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command openssl -ErrorAction SilentlyContinue)) {
  Write-Warning "OpenSSL was not found in PATH. Falling back to PowerShell New-SelfSignedCertificate + PFX export or install Git/OpenSSL."
  Write-Host "Using Windows Certificate Store (PKI module)..."

  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

  $rootCa = New-SelfSignedCertificate `
    -DnsName "Vivamus LAN Root CA" `
    -CertStoreLocation "Cert:\LocalMachine\My" `
    -KeyUsage CertSign,CRLSign `
    -BasicConstraints "CA:true", "PathLength:1" `
    -NotAfter (Get-Date).AddYears(10)

  $san = "IPAddress=$LanIp&DNS=$Hostname&DNS=localhost&IPAddress=127.0.0.1"
  $serverCert = New-SelfSignedCertificate `
    -DnsName $Hostname, "localhost" `
    -TextExtension @("2.5.29.17={text}$san") `
    -Signer $rootCa `
    -CertStoreLocation "Cert:\LocalMachine\My" `
    -KeyExportPolicy Exportable `
    -NotAfter (Get-Date).AddDays($ValidDays)

  Export-Certificate -Cert $rootCa -FilePath (Join-Path $OutDir "vivamus-root-ca.cer") | Out-Null
  Export-Certificate -Cert $serverCert -FilePath (Join-Path $OutDir "vivamus-server.cer") | Out-Null

  Write-Host ""
  Write-Host "Exported DER certificates to $OutDir." -ForegroundColor Yellow
  Write-Host "Note: Node.js https.createServer requires PEM key + cert. Install OpenSSL (e.g. via Git for Windows) and run:"
  Write-Host "  powershell -ExecutionPolicy Bypass -File .\scripts\generate-lan-cert.ps1 -LanIp $LanIp -Hostname $Hostname"
  exit 0
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$caKey  = Join-Path $OutDir "vivamus-ca.key"
$caCert = Join-Path $OutDir "vivamus-ca.crt"
$srvKey = Join-Path $OutDir "vivamus-lan.key"
$srvCsr = Join-Path $OutDir "vivamus-lan.csr"
$srvCrt = Join-Path $OutDir "vivamus-lan.crt"
$extCnf = Join-Path $OutDir "san.ext"

Write-Host "[1/3] Generating Vivamus LAN Root CA..." -ForegroundColor Cyan
if (-not (Test-Path $caKey) -or -not (Test-Path $caCert)) {
  & openssl genrsa -out $caKey 4096
  & openssl req -x509 -new -nodes -key $caKey -sha256 -days 3650 `
    -subj "/CN=Vivamus Attendance LAN Root CA/O=Vivamus/C=EG" -out $caCert
}

Write-Host "[2/3] Generating server private key & CSR..." -ForegroundColor Cyan
& openssl genrsa -out $srvKey 2048
& openssl req -new -key $srvKey -subj "/CN=$Hostname/O=Vivamus/C=EG" -out $srvCsr

@"
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage = digitalSignature, nonRepudiation, keyEncipherment, dataEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = $Hostname
DNS.2 = localhost
IP.1 = $LanIp
IP.2 = 127.0.0.1
"@ | Set-Content -Encoding ASCII -Path $extCnf

Write-Host "[3/3] Signing server certificate for $LanIp and $Hostname..." -ForegroundColor Cyan
& openssl x509 -req -in $srvCsr -CA $caCert -CAkey $caKey -CAcreateserial `
  -out $srvCrt -days $ValidDays -sha256 -extfile $extCnf

Remove-Item -Force $srvCsr -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "TLS Certificates created in $OutDir" -ForegroundColor Green
Write-Host "Add these variables to D:\vivamus\.env:"
Write-Host "  BIND_HOST=0.0.0.0"
Write-Host "  PORT=3000"
Write-Host "  LAN_PUBLIC_URL=https://$($LanIp):3000"
Write-Host "  ALLOWED_LAN_ORIGINS=https://$($LanIp):3000,https://$($Hostname):3000"
Write-Host "  HTTPS_CERT_PATH=$srvCrt"
Write-Host "  HTTPS_KEY_PATH=$srvKey"
Write-Host "  HTTPS_CA_PATH=$caCert"
Write-Host ""
Write-Host "Trust Root CA on client devices (required for PWA install & GPS on iOS/Android/Windows):"
Write-Host "  - Windows PCs: certutil -addstore -f `"Root`" `"$caCert`""
Write-Host "  - Android: Settings -> Security -> Encryption & credentials -> Install a certificate -> CA certificate ($caCert)"
Write-Host "  - iOS: AirDrop/open $caCert -> Install Profile -> Settings -> General -> About -> Certificate Trust Settings -> Enable full trust"
