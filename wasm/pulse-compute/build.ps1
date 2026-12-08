$ErrorActionPreference = 'Stop'

$CrateDir = $PSScriptRoot
$RepoRoot = Resolve-Path (Join-Path $CrateDir '..\..')
$ManifestPath = Join-Path $CrateDir 'Cargo.toml'
$TargetWasm = Join-Path $CrateDir 'target\wasm32-unknown-unknown\release\pulse_compute.wasm'
$DestWasm = Join-Path $RepoRoot 'ui\pulse-compute.wasm'

Write-Host '[wasm:test] Running offline Rust unit tests...'
cargo test --manifest-path $ManifestPath --offline
if ($LASTEXITCODE -ne 0) {
  throw "cargo test --offline failed with exit code $LASTEXITCODE"
}

Write-Host '[wasm:build] Compiling pulse-compute (wasm32-unknown-unknown --release --offline)...'
cargo build --manifest-path $ManifestPath --target wasm32-unknown-unknown --release --offline
if ($LASTEXITCODE -ne 0) {
  throw "cargo build --target wasm32-unknown-unknown --release --offline failed with exit code $LASTEXITCODE"
}

if (-not (Test-Path $TargetWasm)) {
  throw "Expected compiled wasm binary not found at $TargetWasm"
}

Copy-Item -Path $TargetWasm -Destination $DestWasm -Force
$Info = Get-Item $DestWasm
Write-Host "[wasm:build] Copied $($Info.Length) bytes -> $DestWasm"
