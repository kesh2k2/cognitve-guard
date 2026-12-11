#requires -Version 5.1
[CmdletBinding()]
param(
    [ValidatePattern('^[A-Za-z0-9._:-]+$')][string]$Serial,
    [switch]$ExerciseConsent,
    [ValidateRange(10, 120)][int]$UiTimeoutSeconds = 35,
    [ValidateRange(30, 600)][int]$ManualTimeoutSeconds = 120
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
$results = [Collections.Generic.List[object]]::new()
$cleanup = [Collections.Generic.List[string]]::new()
$started = [DateTime]::UtcNow
$runClock = [Diagnostics.Stopwatch]::StartNew()
$script:adbPath = $null
$script:selectedSerial = $null
$script:crashCount = 0
$dumpPath = '/data/local/tmp/cg-privacy-' + [Guid]::NewGuid().ToString('N') + '.xml'
$appPackage = 'com.cognitiveguard'
$appHasFocus = "dumpsys window | grep mCurrentFocus | grep -E '(^|[[:space:]])com[.]cognitiveguard/'"

# Match both standalone Text nodes and Android's merged descriptions on React Native controls.
$usageTab = '^Usage(?:,.*)?$'
$statusHeading = '^Monitoring status$'
$disabledNotice = 'Event processing is disabled in this build\.'
$disclosureHeading = '^Your privacy comes first$'
$agreement = '^I understand the information above and agree'
$openSettings = '^Open Accessibility settings$'
$enableButton = '^Enable metadata prototype$'
$resumeButton = '^Resume monitoring$'
$pauseButton = '^Pause monitoring$'
$revokeButton = '^Revoke content consent$'
$settingsError = '^Settings unavailable$|^Unable to complete action$'
$fatalUi = $settingsError + '|^Render Error$|^LogBox$|^Uncaught Error$|^Unable to load script|^Development server returned response error code|^Unable to load usage$|^Analysis unavailable$|^Refresh unsuccessful$'
$prototypeApps = [ordered]@{
    'com.google.android.youtube'   = 'YouTube Shorts'
    'com.facebook.katana'         = 'Facebook Reels'
    'com.facebook.lite'           = 'Facebook Reels'
    'com.instagram.android'       = 'Instagram Reels'
    'com.instagram.lite'          = 'Instagram Reels'
    'com.zhiliaoapp.musically'    = 'Short-form videos'
    'com.zhiliaoapp.musically.go' = 'Short-form videos'
    'com.ss.android.ugc.trill'    = 'Short-form videos'
}

function Assert-PrivacyCheck([bool]$Condition, [string]$Reason) {
    if (-not $Condition) { throw "FAIL: $Reason" }
}

function Invoke-Adb([string[]]$Arguments, [switch]$NoDevice, [int]$TimeoutSeconds = 10) {
    if (-not $NoDevice) { $Arguments = @('-s', $script:selectedSerial) + $Arguments }
    $command = [Diagnostics.ProcessStartInfo]::new($script:adbPath)
    # Quote each argument for Windows so shell commands remain a single adb argument.
    $command.Arguments = ($Arguments | ForEach-Object {
        '"' + (($_ -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"'
    }) -join ' '
    $command.UseShellExecute = $false
    $command.CreateNoWindow = $true
    $command.RedirectStandardOutput = $true
    $command.RedirectStandardError = $true
    $command.StandardOutputEncoding = [Text.Encoding]::UTF8
    $process = [Diagnostics.Process]::Start($command)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
            try { $process.Kill() } catch [InvalidOperationException] {}
            throw 'BLOCKED: An ADB command timed out. Check the USB connection and keep the device unlocked.'
        }
        if (-not [Threading.Tasks.Task]::WaitAll(@($stdout, $stderr), 2000)) {
            throw 'BLOCKED: ADB did not close its output streams.'
        }
        # Keep raw ADB output out of the report, including commands that fail.
        return [pscustomobject]@{ Code = $process.ExitCode; Output = $stdout.Result }
    } finally {
        $process.Dispose()
    }
}

function Invoke-DeviceShell([string]$Command, [int]$TimeoutSeconds = 10) {
    Invoke-Adb @('shell', $Command) -TimeoutSeconds $TimeoutSeconds
}

function Test-AppFocus {
    $focus = Invoke-DeviceShell ($appHasFocus + ' >/dev/null')
    return $focus.Code -eq 0
}

function Get-CrashCount {
    # Filter on-device and return only the count for this package's AndroidRuntime records.
    $count = Invoke-DeviceShell "logcat -b crash -d -s AndroidRuntime | grep -Fc 'Process: com.cognitiveguard,' || true"
    if ($count.Code -ne 0 -or $count.Output.Trim() -notmatch '^\d+$') {
        throw 'BLOCKED: The Android crash buffer could not be checked.'
    }
    return [int]$count.Output.Trim()
}

function Assert-NoNewCrash {
    if ((Get-CrashCount) -gt $script:crashCount) { throw 'FAIL: Android recorded a new CognitiveGuard crash.' }
    $dialog = Invoke-DeviceShell "dumpsys window | grep mCurrentFocus | grep -E 'Application (Error|Not Responding): com[.]cognitiveguard' >/dev/null"
    if ($dialog.Code -eq 0) { throw 'FAIL: Android is showing a CognitiveGuard crash or ANR dialog.' }
}

function Get-AppHierarchy {
    # The package checks run on the phone. Only a hierarchy belonging to CognitiveGuard can reach the host.
    $dump = @'
umask 077
trap 'rm -f DUMP_PATH' EXIT HUP INT TERM
APP_HAS_FOCUS >/dev/null || exit 42
uiautomator dump DUMP_PATH >/dev/null 2>&1 && test -s DUMP_PATH || exit 43
APP_HAS_FOCUS >/dev/null || exit 42
if grep -o 'package="[^"]*"' DUMP_PATH | grep -Fvx 'package="com.cognitiveguard"' >/dev/null; then exit 42; fi
if grep -Eq 'password="true"|class="android\.widget\.EditText"' DUMP_PATH; then exit 42; fi
cat DUMP_PATH
'@
    $response = Invoke-DeviceShell ($dump.Replace("`r", '').Replace('DUMP_PATH', $dumpPath).Replace('APP_HAS_FOCUS', $appHasFocus)) 20
    if ($response.Code -in 42, 43) { return $null }
    if ($response.Code -ne 0) { throw 'BLOCKED: ADB could not retrieve the CognitiveGuard hierarchy.' }
    try {
        $tree = [xml]$response.Output
    } catch {
        throw 'BLOCKED: UI Automator returned invalid XML.'
    }
    if (-not $tree.SelectSingleNode('/hierarchy/node[@package="com.cognitiveguard"]')) { return $null }
    return $tree
}

function Find-UiNode([xml]$Tree, [string]$Pattern, [switch]$Control) {
    foreach ($node in $Tree.SelectNodes('//node[@package="com.cognitiveguard"]')) {
        if ($node.GetAttribute('text') -notmatch $Pattern -and $node.GetAttribute('content-desc') -notmatch $Pattern) {
            continue
        }
        if (-not $Control) { return $node }
        for ($candidate = $node; $candidate.Name -eq 'node'; $candidate = $candidate.ParentNode) {
            if ($candidate.GetAttribute('scrollable') -eq 'true') { break }
            if ($candidate.GetAttribute('clickable') -eq 'true' -or
                $candidate.GetAttribute('checkable') -eq 'true' -or
                $candidate.GetAttribute('focusable') -eq 'true' -or
                $candidate.GetAttribute('class') -eq 'android.widget.Button') { return $candidate }
        }
    }
    return $null
}

function Get-NodeBounds([System.Xml.XmlElement]$Node) {
    $box = [regex]::Match($Node.GetAttribute('bounds'), '^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$')
    if (-not $box.Success) { throw 'BLOCKED: The target was missing UI Automator bounds.' }
    $left, $top, $right, $bottom = @(1..4 | ForEach-Object { [int]$box.Groups[$_].Value })
    return [pscustomobject]@{ X = [int](($left + $right) / 2); Top = $top; Bottom = $bottom; Height = $bottom - $top }
}

function Invoke-UiInput([string]$Command) {
    # Recheck focus in the same shell invocation as the gesture.
    $result = Invoke-DeviceShell "$appHasFocus >/dev/null && input $Command"
    if ($result.Code -ne 0) { throw 'BLOCKED: The phone left CognitiveGuard before the UI action. Return to the app and keep it in the foreground.' }
}

function Move-UiScroll([xml]$Tree, [ValidateSet('Up', 'Down')][string]$Direction) {
    $panes = @($Tree.SelectNodes('//node[@scrollable="true"]') | ForEach-Object { Get-NodeBounds $_ })
    if ($panes.Count -eq 0) { return $false }
    $pane = $panes | Sort-Object Height -Descending | Select-Object -First 1
    if ($pane.Height -lt 40) { return $false }
    $upper = [int]($pane.Top + $pane.Height * 0.25)
    $lower = [int]($pane.Top + $pane.Height * 0.75)
    if ($Direction -eq 'Up') { $from = $upper; $to = $lower } else { $from = $lower; $to = $upper }
    Invoke-UiInput "swipe $($pane.X) $from $($pane.X) $to 420"
    return $true
}

function Wait-UiNode {
    param(
        [string]$Pattern, [string]$Expected,
        [switch]$Control, [ValidateSet('None', 'Up', 'Down')][string]$Scroll = 'None',
        [string]$Attribute, [string]$Value
    )
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $swipes = 0
    $seenTree = $false
    do {
        $tree = Get-AppHierarchy
        if ($tree) {
            $seenTree = $true
            if (Find-UiNode $tree $fatalUi) { throw 'FAIL: An unexpected CognitiveGuard error screen or dialog appeared.' }
            $found = Find-UiNode $tree $Pattern -Control:$Control
            if ($found -and (-not $Attribute -or $found.GetAttribute($Attribute) -eq $Value)) { return $found }
            if (-not $found -and $Scroll -ne 'None' -and $swipes -lt 12 -and (Move-UiScroll $tree $Scroll)) {
                $swipes++
            }
        }
        Start-Sleep -Milliseconds 250
    } while ($clock.Elapsed.TotalSeconds -lt $UiTimeoutSeconds)
    Assert-NoNewCrash
    if (-not (Test-AppFocus)) { throw 'BLOCKED: CognitiveGuard did not return to the foreground before the timeout.' }
    if (-not $seenTree) { throw 'BLOCKED: UI Automator could not capture a CognitiveGuard-only hierarchy.' }
    throw "FAIL: Timed out waiting for $Expected."
}

function Press-UiNode([System.Xml.XmlElement]$Node) {
    Assert-PrivacyCheck ($Node.GetAttribute('enabled') -eq 'true') 'The requested control is disabled.'
    $point = Get-NodeBounds $Node
    Assert-PrivacyCheck ($point.Height -gt 0) 'The requested control has no visible height.'
    Invoke-UiInput "tap $($point.X) $([int]($point.Top + $point.Height / 2))"
}

function Press-Ui([string]$Pattern, [string]$Expected, [string]$Scroll = 'None') {
    Press-UiNode (Wait-UiNode $Pattern $Expected -Control -Scroll $Scroll)
}

function Start-CognitiveGuard {
    $start = Invoke-DeviceShell 'am start -W -n com.cognitiveguard/.MainActivity' 25
    if ($start.Code -ne 0 -or $start.Output -match '(?m)^Error:') {
        throw 'BLOCKED: Android could not start CognitiveGuard MainActivity.'
    }
}

function Open-Usage {
    # A force-stop can return the UI to its onboarding stack, even with permissions already granted.
    $continue = '^Get Started$|^Continue$|^Continue to CognitiveGuard$'
    $routes = $usageTab + '|' + $continue + '|^Enable Required Permissions$|^Go back$'
    for ($step = 0; $step -lt 7; $step++) {
        $route = Wait-UiNode $routes 'the Usage tab or a known onboarding control' -Control
        $tree = $route.OwnerDocument
        if (Find-UiNode $tree $usageTab -Control) {
            Press-Ui $usageTab 'the Usage tab'
            $null = Wait-UiNode '^Today.s Usage$|^Overall Behaviour Intelligence$' 'the Usage screen' -Scroll Up
            return
        }
        if (Find-UiNode $tree '^Enable Required Permissions$') {
            Write-Host 'On the phone, finish CognitiveGuard onboarding if you approve its required permissions, then return to the app.'
            Wait-ManualAction {
                $onboarding = Get-AppHierarchy
                $onboarding -and (Find-UiNode $onboarding ('^Continue to CognitiveGuard$|' + $usageTab))
            } 'Required onboarding permissions were not completed.'
            continue
        }
        $next = Find-UiNode $tree $continue -Control
        if ($next) {
            Press-UiNode $next
        } else {
            Press-Ui '^Go back$' 'the screen back button'
        }
    }
    throw 'BLOCKED: The app did not reach the Usage tab through its known navigation path.'
}

function Open-ContentPrivacy {
    Open-Usage
    Press-Ui '^Short-form Content Intelligence$' 'the Content Intelligence entry' Down
    $null = Wait-UiNode '^Refresh settings$' 'the Content Intelligence header' -Control
    $null = Wait-UiNode $statusHeading 'the loaded monitoring status' -Scroll Down
}

function Test-ServicePermission {
    $permission = Invoke-DeviceShell "settings get secure enabled_accessibility_services | tr ':' '\n' | grep -Ex 'com[.]cognitiveguard/(com[.]cognitiveguard)?[.]accessibility[.]CognitiveAccessibilityService' >/dev/null"
    if ($permission.Code -notin 0, 1) { throw 'BLOCKED: The Android Accessibility permission could not be read.' }
    return $permission.Code -eq 0
}

function Wait-ManualAction([scriptblock]$IsComplete, [string]$Reason) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    do {
        if (& $IsComplete) { return }
        Start-Sleep -Seconds 2
    } while ($clock.Elapsed.TotalSeconds -lt $ManualTimeoutSeconds)
    throw "BLOCKED: $Reason"
}

function Assert-Configured {
    $null = Wait-UiNode '^Configured\s*[^\w]+\s*processing disabled$' 'configured status with processing disabled' -Scroll Up
    $null = Wait-UiNode '^1 selected$' 'one saved application' -Scroll Down
    $null = Wait-UiNode $script:appRow 'the same selected application' -Control -Scroll Down -Attribute 'checked' -Value 'true'
    $null = Wait-UiNode $pauseButton 'the Pause monitoring action' -Control -Scroll Down -Attribute 'enabled' -Value 'true'
    $null = Wait-UiNode $revokeButton 'the revocation action for granted consent' -Control -Scroll Down
}

function Assert-Revoked {
    $null = Wait-UiNode '^Not configured$' 'the unconfigured status after revocation' -Scroll Up
    $null = Wait-UiNode '^0 selected$' 'zero selected applications after revocation' -Scroll Down
    $null = Wait-UiNode $script:appRow 'the cleared test application checkbox' -Control -Scroll Down -Attribute 'checked' -Value 'false'
    $null = Wait-UiNode $agreement 'a fresh unchecked consent checkbox' -Control -Scroll Down -Attribute 'checked' -Value 'false'
    $null = Wait-UiNode $enableButton 'the disabled enable action after revocation' -Control -Scroll Down -Attribute 'enabled' -Value 'false'
}

function Revoke-TestConsent {
    Press-Ui $revokeButton 'the Revoke content consent action' Down
    Press-Ui '^Revoke consent$' 'the confirmation to revoke test consent'
    Assert-Revoked
    $script:consentMayHaveChanged = $false
}

function Invoke-PrivacyCase([int]$Id, [string]$Name, [scriptblock]$Check) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $outcome = 'PASS'
    $reason = 'Expected state verified through the device UI.'
    try {
        & $Check
        Assert-NoNewCrash
    } catch {
        $message = $_.Exception.Message
        if ($message -match '^(FAIL|SKIPPED|BLOCKED): (.+)$') {
            $outcome = $Matches[1]
            $reason = $Matches[2]
        } else {
            $outcome = 'FAIL'
            $reason = 'The runner encountered an unexpected error. Raw device output was omitted.'
        }
    }
    $results.Add([pscustomobject]@{
        id = $Id; name = $Name; status = $outcome; reason = $reason
        durationSeconds = [Math]::Round($clock.Elapsed.TotalSeconds, 2)
    })
    Write-Host ('[{0}] {1:D2} {2} - {3}' -f $outcome, $Id, $Name, $reason)
}

function Require-DeviceReady {
    if ($setupBlocker) { throw "BLOCKED: $setupBlocker" }
}

function Require-Case([int]$Id) {
    $result = $results | Where-Object id -eq $Id
    if ($result.status -ne 'PASS') { throw "BLOCKED: Test $Id did not establish the required starting state." }
}

function Require-ConsentExercise {
    if (-not $ExerciseConsent) { throw "SKIPPED: $mutationBlocker" }
    if ($mutationBlocker) { throw "BLOCKED: $mutationBlocker" }
}

$setupBlocker = $null
$originalPermission = $null
$mutationBlocker = if ($ExerciseConsent) {
    'The Content Intelligence starting state could not be established.'
} else {
    'Use -ExerciseConsent to run cases that exercise test consent.'
}
$script:consentMayHaveChanged = $false
$script:grantAttempted = $false
$script:appRow = $null
$script:draftChanged = $false
$script:permissionChangeRequested = $false

try {
    $script:adbPath = (Get-Command adb.exe -CommandType Application).Source
    $devices = Invoke-Adb @('devices') -NoDevice
    $online = @([regex]::Matches($devices.Output, '(?m)^([A-Za-z0-9._:-]+)\s+device\s*$') | ForEach-Object { $_.Groups[1].Value })
    if ($devices.Code -ne 0) { throw 'BLOCKED: ADB could not list connected devices.' }
    if ($Serial) {
        if ($online -cnotcontains $Serial) { throw 'BLOCKED: The requested Android device is offline or unauthorized.' }
        $script:selectedSerial = $Serial
    } elseif ($online.Count -eq 1) {
        $script:selectedSerial = $online[0]
    } elseif ($online.Count -eq 0) {
        throw 'BLOCKED: No authorized Android device. Connect USB and approve the USB debugging prompt.'
    } else {
        throw 'BLOCKED: Multiple authorized devices. Use -Serial to choose the test device.'
    }
    $installed = Invoke-Adb @('shell', 'pm', 'path', $appPackage)
    if ($installed.Code -ne 0 -or $installed.Output -notmatch '(?m)^package:') {
        throw 'BLOCKED: CognitiveGuard is not installed for the active Android user.'
    }
    $contentConfig = Get-Content -Raw -LiteralPath (Join-Path $repo 'android/app/src/main/java/com/cognitiveguard/content/ContentConfig.kt')
    $serviceConfig = Get-Content -Raw -LiteralPath (Join-Path $repo 'android/app/src/main/res/xml/accessibility_service_config.xml')
    if ($contentConfig -notmatch '\bEVENT_PROCESSING_ENABLED\s*=\s*false\b' -or $serviceConfig -notmatch 'android:canRetrieveWindowContent="false"') {
        throw 'BLOCKED: The checked-out source does not declare both prototype safety settings as false.'
    }
    $script:crashCount = Get-CrashCount
    $originalPermission = Test-ServicePermission
} catch {
    if ($_.Exception.Message -match '^BLOCKED: (.+)$') { $setupBlocker = $Matches[1] }
    else { $setupBlocker = 'ADB or the local prototype configuration is unavailable.' }
}

try {
    Invoke-PrivacyCase 1 'Open Content Intelligence from Usage' {
        Require-DeviceReady
        if (-not (Test-AppFocus)) { Start-CognitiveGuard }
        Open-ContentPrivacy
        $null = Wait-UiNode '^Content Intelligence$' 'the Content Intelligence title'
    }

    Invoke-PrivacyCase 2 'Reject outdated consent' {
        throw 'SKIPPED: No safe outdated-consent fixture is available through the production UI. Stale-consent rejection was not verified.'
    }

    if ($ExerciseConsent -and $results[0].status -eq 'PASS') {
        try {
            $initial = Wait-UiNode '^(Not configured|Paused|Permission required|Configured\s*[^\w]+\s*processing disabled)$' 'the initial privacy state' -Scroll Up
            if ($initial.GetAttribute('text') -ne 'Not configured' -and $initial.GetAttribute('content-desc') -ne 'Not configured') {
                $mutationBlocker = 'Existing granted consent was detected. Use a profile with no current consent for reversible lifecycle tests.'
            } else {
                $null = Wait-UiNode $disabledNotice 'the disabled event-processing disclosure' -Scroll Up
                Write-Host 'These tests temporarily grant, configure, pause, resume and revoke test consent using the app UI.'
                Write-Host 'A stale consent record, if present, can be overwritten. Use a test profile and close private screens.'
                $answer = Read-Host 'Type TEST CONSENT to explicitly authorize those changes on this device'
                if ($answer -ceq 'TEST CONSENT') { $mutationBlocker = $null }
                else { $mutationBlocker = 'Temporary consent changes were not confirmed.' }
            }
        } catch {
            $mutationBlocker = 'The runner could not establish a safe starting state for temporary consent changes.'
        }
    }

    Invoke-PrivacyCase 3 'Require explicit consent before enabling monitoring' {
        Require-ConsentExercise
        Require-Case 1
        $appOption = $null
        foreach ($option in $prototypeApps.GetEnumerator()) {
            $package = Invoke-Adb @('shell', 'pm', 'list', 'packages', '-e', [string]$option.Key)
            $exactPackage = '(?m)^package:' + [regex]::Escape([string]$option.Key) + '\s*$'
            if ($package.Code -eq 0 -and $package.Output -match $exactPackage) { $appOption = [string]$option.Value; break }
        }
        if (-not $appOption) { throw 'BLOCKED: No supported application is installed and enabled.' }
        $null = Wait-UiNode '^0 selected$' 'zero selected applications at baseline' -Scroll Down
        $row = Wait-UiNode ([regex]::Escape($appOption)) 'an installed supported application checkbox' -Control -Scroll Down -Attribute 'checked' -Value 'false'
        Assert-PrivacyCheck ($row.GetAttribute('checkable') -eq 'true') 'The selected target is not an application checkbox.'
        $rowLabel = $row.GetAttribute('content-desc')
        if (-not $rowLabel) { $rowLabel = $row.GetAttribute('text') }
        if (-not $rowLabel) { throw 'BLOCKED: The installed application checkbox has no stable UI label.' }
        $script:appRow = '^' + [regex]::Escape($rowLabel) + '$'
        $script:draftChanged = $true
        Press-UiNode $row
        $null = Wait-UiNode $script:appRow 'the checked application draft' -Control -Attribute 'checked' -Value 'true'
        $null = Wait-UiNode '^1 selected$' 'one selected application without consent' -Scroll Up
        $null = Wait-UiNode $agreement 'an unchecked consent checkbox' -Control -Scroll Down -Attribute 'checked' -Value 'false'
        $null = Wait-UiNode $enableButton 'the disabled enable action with an application selected but no consent' -Control -Scroll Down -Attribute 'enabled' -Value 'false'
    }

    Invoke-PrivacyCase 4 'Require disclosure before the Accessibility settings action' {
        Require-Case 1
        if (Test-ServicePermission) { throw 'SKIPPED: Accessibility is already enabled, so the app hides the settings action.' }
        $initial = Wait-UiNode '^(Not configured|Permission required)$' 'the initial permission and consent state' -Scroll Up
        if ($initial.GetAttribute('text') -eq 'Permission required' -or $initial.GetAttribute('content-desc') -eq 'Permission required') {
            throw 'BLOCKED: An existing grant prevents checking disclosure gating for fresh consent.'
        }
        $disclosure = Wait-UiNode $disclosureHeading 'the privacy disclosure before reaching the settings action' -Scroll Down
        $settingsOnSameScreen = Find-UiNode $disclosure.OwnerDocument $openSettings -Control
        if ($settingsOnSameScreen) {
            Assert-PrivacyCheck ((Get-NodeBounds $disclosure).Top -lt (Get-NodeBounds $settingsOnSameScreen).Top) 'The settings action appears above the privacy disclosure.'
        }
        $null = Wait-UiNode $agreement 'the unchecked disclosure acknowledgement' -Control -Scroll Down -Attribute 'checked' -Value 'false'
        $null = Wait-UiNode $openSettings 'the disabled Open Accessibility settings action before agreement' -Control -Scroll Down -Attribute 'enabled' -Value 'false'
        $null = Wait-UiNode '^Review the disclosure and tick the consent checkbox' 'the disclosure-gating instruction' -Scroll Down
    }

    Invoke-PrivacyCase 5 'Configure monitoring with an application and test consent' {
        Require-ConsentExercise
        Require-Case 3
        $null = Wait-UiNode $disabledNotice 'the disabled event-processing disclosure' -Scroll Up
        $confirmation = Wait-UiNode $agreement 'the unchecked agreement control' -Control -Scroll Down -Attribute 'checked' -Value 'false'
        Press-UiNode $confirmation
        $null = Wait-UiNode $agreement 'the checked agreement control' -Control -Attribute 'checked' -Value 'true'
        if (-not (Test-ServicePermission)) {
            $script:permissionChangeRequested = $true
            Press-Ui $openSettings 'the enabled Open Accessibility settings action after agreement' Down
            Write-Host 'On the phone, open Accessibility > Installed services (or Installed apps) > CognitiveGuard.'
            Write-Host 'If you approve, enable only CognitiveGuard, confirm the Android dialog, and return to CognitiveGuard using Back.'
            Wait-ManualAction { (Test-AppFocus) -and (Test-ServicePermission) } 'CognitiveGuard Accessibility permission was not granted and returned to the app in time.'
        }
        $null = Wait-UiNode '^Permission enabled$' 'the app-confirmed Accessibility permission' -Scroll Down
        $enable = Wait-UiNode $enableButton 'the enabled metadata prototype action' -Control -Scroll Down -Attribute 'enabled' -Value 'true'
        $script:consentMayHaveChanged = $true
        $script:grantAttempted = $true
        Press-UiNode $enable
        Assert-Configured
    }

    Invoke-PrivacyCase 6 'Show that event processing is disabled' {
        Require-Case 1
        $null = Wait-UiNode $disabledNotice 'the explicit disabled event-processing notice' -Scroll Up
    }

    Invoke-PrivacyCase 7 'Pause and resume monitoring configuration' {
        Require-ConsentExercise
        Require-Case 5
        Press-Ui $pauseButton 'the Pause monitoring action' Down
        $null = Wait-UiNode '^Paused$' 'the Paused status' -Scroll Up
        $null = Wait-UiNode '^1 selected$' 'the selected application retained while paused' -Scroll Down
        $null = Wait-UiNode $script:appRow 'the checked test application while paused' -Control -Scroll Down -Attribute 'checked' -Value 'true'
        Press-Ui $resumeButton 'the Resume monitoring action with existing consent' Down
        Assert-Configured
    }

    Invoke-PrivacyCase 8 'Persist consent, application selection, and configuration after force-stop' {
        Require-ConsentExercise
        Require-Case 7
        $stop = Invoke-DeviceShell 'am force-stop com.cognitiveguard && ! pidof com.cognitiveguard >/dev/null'
        Assert-PrivacyCheck ($stop.Code -eq 0) 'Android did not confirm that the CognitiveGuard process stopped.'
        Start-CognitiveGuard
        Open-ContentPrivacy
        Assert-Configured
    }

    Invoke-PrivacyCase 9 'Revoke consent and clear monitoring configuration and selection' {
        Require-ConsentExercise
        Require-Case 5
        $null = Wait-UiNode '^Refresh settings$' 'the privacy screen before revocation' -Control
        # Start above the actions so this also works after a failed persistence check.
        $null = Wait-UiNode $statusHeading 'the monitoring status before revocation' -Scroll Up
        Revoke-TestConsent
        $cleanup.Add('Test consent was revoked and zero selected applications were verified.')
    }

    Invoke-PrivacyCase 10 'Smoke-test Usage and Behaviour Intelligence' {
        Require-DeviceReady
        Open-Usage
        Press-Ui '^Today$' 'the Today period selector'
        $null = Wait-UiNode '^Today.s Usage$' 'the Usage screen heading' -Scroll Up
        $null = Wait-UiNode '^Total Screen Time$|^No usage data yet$' 'loaded Usage data or its empty state' -Scroll Down
        Press-Ui '^Overall Behaviour Intelligence$' 'the overall Behaviour Intelligence entry' Up
        $null = Wait-UiNode '^Refresh behaviour analysis$' 'the Behaviour Intelligence refresh action' -Control
        $null = Wait-UiNode '^Behaviour Intelligence$' 'the Behaviour Intelligence heading'
        $null = Wait-UiNode '^Last updated |^No recorded sessions$|^Usage overview$' 'completed Behaviour Intelligence analysis or its empty state' -Scroll Down
    }
} finally {
    if ($script:consentMayHaveChanged -or $script:draftChanged) {
        try {
            Open-ContentPrivacy
            if ($script:consentMayHaveChanged) {
                $initial = Wait-UiNode '^(Not configured|Paused|Permission required|Configured\s*[^\w]+\s*processing disabled)$' 'the state before privacy cleanup' -Scroll Up
                if ($initial.GetAttribute('text') -eq 'Not configured' -or $initial.GetAttribute('content-desc') -eq 'Not configured') {
                    Assert-Revoked
                    $script:consentMayHaveChanged = $false
                } else {
                    Revoke-TestConsent
                }
                $cleanup.Add('Cleanup verified no active test consent, tracking configuration, or application selection.')
            } else {
                $null = Wait-UiNode '^0 selected$' 'zero selected applications after discarding the draft' -Scroll Down
            }
            $script:draftChanged = $false
        } catch {
            $cleanup.Add('BLOCKED: Test consent, monitoring configuration, or the draft selection may remain. Open Content Intelligence, refresh, and revoke any test consent manually.')
        }
    }
    if ($script:permissionChangeRequested -and -not $originalPermission) {
        try {
            if (Test-ServicePermission) {
                Write-Host 'Restore the original Accessibility permission on the phone. Open Android Settings > Accessibility > Installed services (or Installed apps) > CognitiveGuard, and switch it off.'
                Wait-ManualAction { -not (Test-ServicePermission) } 'CognitiveGuard Accessibility permission may remain enabled.'
            }
            $cleanup.Add('Original disabled Android Accessibility permission verified.')
        } catch {
            $cleanup.Add('BLOCKED: Original Accessibility permission could not be verified. CognitiveGuard may remain enabled in Android Accessibility settings.')
        }
    }
    if ($script:grantAttempted) {
        $cleanup.Add('Any pre-existing outdated consent record may have been overwritten by the test grant and cannot be restored through the UI.')
    }
    if ($script:selectedSerial) {
        try {
            $removed = Invoke-DeviceShell "rm -f $dumpPath && test ! -e $dumpPath"
            if ($removed.Code -ne 0) { throw 'Temporary file cleanup failed.' }
        } catch {
            $cleanup.Add('BLOCKED: Removal of the temporary device hierarchy could not be verified.')
        }
    }

    $totals = [ordered]@{}
    foreach ($status in @('PASS', 'FAIL', 'SKIPPED', 'BLOCKED')) {
        $totals[$status.ToLowerInvariant()] = @($results | Where-Object status -eq $status).Count
    }
    $report = [ordered]@{
        startedUtc = $started.ToString('o'); finishedUtc = [DateTime]::UtcNow.ToString('o')
        durationSeconds = [Math]::Round($runClock.Elapsed.TotalSeconds, 2)
        mode = $(if ($ExerciseConsent) { 'exercise-consent' } else { 'read-only' })
        totals = $totals; results = $results.ToArray(); cleanup = $cleanup.ToArray()
    }
    $reportDirectory = Join-Path $repo 'test-results/content-privacy'
    $null = New-Item -ItemType Directory -Path $reportDirectory -Force
    $reportPath = Join-Path $reportDirectory ('content-privacy-' + $started.ToString("yyyyMMdd'T'HHmmssffff'Z'") + '.json')
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $reportPath -Encoding UTF8
    Write-Host ('{0} passed, {1} failed, {2} skipped, {3} blocked' -f $totals.pass, $totals.fail, $totals.skipped, $totals.blocked)
    foreach ($note in $cleanup) { Write-Host $note }
    Write-Host "Report saved to $reportPath"
}

if ($totals.fail -gt 0) { exit 1 }
if ($totals.blocked -gt 0 -or @($cleanup | Where-Object { $_ -like 'BLOCKED:*' }).Count -gt 0) { exit 2 }
exit 0
