$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$assets = @('index.html', 'main.js', 'styles.css', 'NOTICES.txt', 'assets')
$paths = $assets | ForEach-Object { Join-Path $root $_ }
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$config = Get-Content -LiteralPath (Join-Path $root 'config.js') -Raw -Encoding utf8
$pattern = 'https://github\.com/[^/]+/[^/]+/releases/download/[^/]+/([\w.-]+\.(?:msi|exe))'
$files = @([regex]::Matches($config, $pattern) | ForEach-Object { $_.Groups[1].Value })
$local = @($files | Where-Object { Test-Path -LiteralPath (Join-Path $root "downloads/$_") -PathType Leaf })
$offline = $files.Count -eq 2 -and $local.Count -eq $files.Count
if ($offline) {
    $config = $config -replace $pattern, './downloads/$1'
}
$packagedConfig = Join-Path $dist 'config.js'
Set-Content -LiteralPath $packagedConfig -Value $config -Encoding utf8
$paths += $packagedConfig
$destination = Join-Path $dist 'Inkdown-showcase.zip'
Compress-Archive -LiteralPath $paths -DestinationPath $destination -Force -CompressionLevel Optimal
if ($offline) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::Open($destination, [IO.Compression.ZipArchiveMode]::Update)
    try {
        foreach ($file in $files) {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $root "downloads/$file"), "downloads/$file") | Out-Null
        }
    } finally {
        $zip.Dispose()
    }
}
Get-Item -LiteralPath $destination | Select-Object -Property FullName,Length
