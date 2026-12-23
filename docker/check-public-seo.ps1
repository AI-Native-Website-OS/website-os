# PowerShell 7+. Anonymous, read-only checks. No database or admin access.
param([Parameter(Mandatory)][uri]$Site)
$ErrorActionPreference = 'Stop'
if ($Site.Scheme -notin 'http','https' -or $Site.UserInfo -or $Site.PathAndQuery -ne '/') {
    throw 'Pass an HTTP(S) site origin, e.g. https://www.example.org'
}
$origin = $Site.GetLeftPart([UriPartial]::Authority)
$errorsFound = [Collections.Generic.List[string]]::new()

function Read-PublicResource([string]$Path) {
    $response = Invoke-WebRequest -Uri ($origin + $Path) -TimeoutSec 15 -SkipHttpErrorCheck -Headers @{ 'Cache-Control' = 'no-cache' }
    if ($response.StatusCode -ne 200) { throw "$Path HTTP $($response.StatusCode)" }
    return [pscustomobject]@{
        Type = [string]$response.Headers['Content-Type']
        Text = [Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
    }
}
function Test-PublicResult([bool]$Ok, [string]$Label) {
    if ($Ok) { Write-Host "PASS $Label" } else { Write-Host "FAIL $Label"; $errorsFound.Add($Label) }
}

$detail = ''
foreach ($name in 'robots.txt','llms.txt','llms-full.txt','sitemap.xml') {
    try {
        $root = Read-PublicResource "/$name"
        $api = Read-PublicResource "/api/seo/documents/$name"
        $mime = if ($name -eq 'sitemap.xml') { '^(application|text)/xml\b' } else { '^text/plain\b' }
        Test-PublicResult ($root.Type -match $mime -and $api.Type -match $mime -and $root.Text -ceq $api.Text) "$name root=$($root.Text.Length) api=$($api.Text.Length)"
        if ($name -eq 'robots.txt') {
            Test-PublicResult ($root.Text.Contains("$origin/sitemap.xml")) 'robots sitemap link'
        } elseif ($name -eq 'sitemap.xml') {
            $xml = [Xml.XmlDocument]::new()
            $xml.XmlResolver = $null
            $xml.LoadXml($root.Text)
            $links = @($xml.urlset.url | ForEach-Object { if ($_.loc) { $_.loc } })
            Test-PublicResult (@($links | Where-Object { $_ -ceq "$origin/" }).Count -eq 1) "sitemap homepage once, total=$($links.Count)"
            $detail = $links | Where-Object { $_.StartsWith("$origin/list/detail?") } | Select-Object -First 1
        } else {
            Test-PublicResult ($root.Text.Contains("]($origin/")) "$name absolute links"
        }
    } catch { Test-PublicResult $false "$name $($_.Exception.Message)" }
}
try {
    $facts = Read-PublicResource '/ai-facts'
    $factsApi = Read-PublicResource '/api/ai-facts/page'
    Test-PublicResult ($facts.Type -match 'text/html' -and $facts.Text -ceq $factsApi.Text) 'AI Facts routing'
} catch { Test-PublicResult $false $_.Exception.Message }

if (!$detail) { Write-Host 'SKIP no detail URL in public sitemap' }
$paths = @('/')
if ($detail) { $paths += ([uri]$detail).PathAndQuery }
foreach ($path in $paths) {
    try {
        $html = (Read-PublicResource $path).Text
        $head = ($html -split '</head>',2)[0]
        Test-PublicResult ($head -match '<title>[^<]+</title>' -and $head.Contains('name="description"') -and
            $head.Contains('name="keywords"') -and $head.Contains('property="og:image"') -and
            $head.Contains('rel="canonical"') -and $html.Contains('<noscript id="public-copy"><article>')) "initial HTML $path"
    } catch { Test-PublicResult $false $_.Exception.Message }
}
if ($errorsFound.Count) { throw "$($errorsFound.Count) public SEO checks failed" }
