param([Parameter(ValueFromRemainingArguments = $true)][string[]]$QaArguments)
$ErrorActionPreference = 'Stop'
$env:QA_EXECUTION_AUTHORIZED = 'task024-pc2-isolated'
$env:QA_EXPECTED_PORT = '5437'
$env:QA_EXPECTED_CLUSTER_ID = '7720998529297593604'
$env:TEST_DATABASE_URL = 'postgres://futebas_app@127.0.0.1:5437/gestor_futebol_test'
$env:TEST_MIGRATOR_DATABASE_URL = 'postgres://futebas_migrator@127.0.0.1:5437/gestor_futebol_test'
$env:DATABASE_URL = 'postgres://futebas_app@127.0.0.1:5437/gestor_futebol_dev'
$env:MIGRATOR_DATABASE_URL = 'postgres://futebas_migrator@127.0.0.1:5437/gestor_futebol_dev'
$env:DATABASE_ADMIN_URL = 'postgres://postgres@127.0.0.1:5437/postgres'
$env:FUTEBAS_RUNTIME_PASSWORD = ''
$env:FUTEBAS_MIGRATOR_PASSWORD = ''
$env:E2E_API_PORT = '3017'
$env:E2E_WEB_PORT = '5187'
$env:API_PORT = '3017'
$env:API_HOST = '127.0.0.1'
$env:AUTH_ALLOWED_ORIGIN = 'http://127.0.0.1:5187'
$env:VITE_API_BASE_URL = 'http://127.0.0.1:3017'
$taskNodeDir = 'C:\Users\Inclu\AppData\Local\npm-cache\_npx\467e8368f001f19b\node_modules\node\bin'
$taskNpmRoot = 'C:\Users\Inclu\AppData\Local\npm-cache\_npx\8f57090139512e53\node_modules'
$taskNodeVersion = (Get-Content -Raw -LiteralPath "$taskNodeDir\..\package.json" | ConvertFrom-Json).version
$taskNpmVersion = (Get-Content -Raw -LiteralPath "$taskNpmRoot\npm\package.json" | ConvertFrom-Json).version
if ($taskNodeVersion -ne '26.14.0' -or $taskNpmVersion -ne '11.21.3') {
    throw 'QA cached Node/npm versions differ from the required toolchain'
}
$env:PATH = "$taskNodeDir;$taskNpmRoot\.bin;$env:PATH"
$env:npm_execpath = "$taskNpmRoot\npm\bin\npm-cli.js"
$env:npm_node_execpath = "$taskNodeDir\node.exe"
if ((Get-Command node.exe).Source -ne "$taskNodeDir\node.exe" -or
    (Get-Command npm.cmd).Source -ne "$taskNpmRoot\.bin\npm.cmd") {
    throw 'QA child PATH does not resolve the isolated Node/npm toolchain'
}
& "$taskNodeDir\node.exe" @QaArguments
exit $LASTEXITCODE
