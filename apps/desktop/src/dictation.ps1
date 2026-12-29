$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

function Send($type, $text = '') {
    [Console]::WriteLine((@{ type = $type; text = $text } | ConvertTo-Json -Compress))
}

function Get-Microphones {
    $category = New-Object -ComObject SAPI.SpObjectTokenCategory
    $category.SetId('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech\AudioInput', $false)
    $category.EnumerateTokens('', '')
}

if ($env:BOARDROOM_SPEECH_LIST -eq '1') {
    $devices = @(Get-Microphones | ForEach-Object {
        @{ id = $_.Id; label = $_.GetDescription() }
    })
    [Console]::WriteLine((ConvertTo-Json -InputObject $devices -Compress))
    exit
}

# System.Speech only exposes the default device. SAPI accepts a specific token per recognizer.
function Start-SelectedInput($recognizer, $device) {
    Add-Type -AssemblyName System.Windows.Forms
    $speech = New-Object -ComObject SAPI.SpInprocRecognizer
    $speech.State = 0
    $token = $speech.GetRecognizers() | Where-Object { $_.Id.EndsWith('\' + $recognizer.Id) } | Select-Object -First 1
    if (!$token) { throw 'Missing speech recognizer' }
    $speech.Recognizer = $token
    $speech.AudioInput = $device
    if ($speech.AudioInput.Id -ne $device.Id) { throw 'Wrong microphone' }
    $context = $speech.CreateRecoContext()
    # _ISpeechRecoContextEvents: StartStream, EndStream, Recognition, Hypothesis, FalseRecognition.
    $events = [Guid]'7B8FCB42-0E9D-4f00-A048-7B04D6179D3D'
    $script:finished = $false
    [Runtime.InteropServices.ComEventsHelper]::Combine($context, $events, 1, [Action[int,object]]{
        Send 'ready' $recognizer.Culture.Name
    })
    [Runtime.InteropServices.ComEventsHelper]::Combine($context, $events, 2, [Action[int,object,object]]{
        $script:finished = $true
    })
    [Runtime.InteropServices.ComEventsHelper]::Combine($context, $events, 7, [Action[int,object,int,object]]{
        param($stream, $position, $kind, $result)
        Send 'final' $result.PhraseInfo.GetText()
    })
    [Runtime.InteropServices.ComEventsHelper]::Combine($context, $events, 8, [Action[int,object,object]]{
        param($stream, $position, $result)
        Send 'partial' $result.PhraseInfo.GetText()
    })
    [Runtime.InteropServices.ComEventsHelper]::Combine($context, $events, 11, [Action[int,object,object]]{
        Send 'unclear'
    })
    $grammar = $context.CreateGrammar()
    $grammar.DictationLoad()
    $grammar.DictationSetState(1)
    $inputPipe = [IO.StreamReader]::new([Console]::OpenStandardInput())
    $stop = $inputPipe.ReadLineAsync()
    $speech.State = 1
    while (!$script:finished) {
        # SAPI dispatches events on the worker's STA thread, including the final phrase on stop.
        [Windows.Forms.Application]::DoEvents()
        if ($stop -and $stop.IsCompleted) {
            $speech.State = 0
            $stop = $null
        }
        Start-Sleep -Milliseconds 30
    }
}

$problem = 'Install a Windows speech recognition language pack, then try again.'
try {
    Add-Type -AssemblyName System.Speech
    $recognizers = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
    $language = [Globalization.CultureInfo]::CurrentUICulture
    $recognizer = $recognizers | Where-Object { $_.Culture.Name -eq $language.Name } | Select-Object -First 1
    if (!$recognizer) {
        $recognizer = $recognizers | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq $language.TwoLetterISOLanguageName } | Select-Object -First 1
    }
    if (!$recognizer) { throw $problem }
    if ($env:BOARDROOM_SPEECH_DEVICE) {
        $problem = 'The selected microphone is unavailable. Choose another input and try again.'
        $device = Get-Microphones | Where-Object { $_.Id -eq $env:BOARDROOM_SPEECH_DEVICE } | Select-Object -First 1
        if (!$device) { throw $problem }
        $problem = 'Could not use the selected microphone. Check Windows microphone access or choose another input.'
        Start-SelectedInput $recognizer $device
        return
    }
    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($recognizer)
    $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    foreach ($name in 'SpeechHypothesized', 'SpeechRecognized', 'SpeechRecognitionRejected', 'RecognizeCompleted') {
        Register-ObjectEvent -InputObject $engine -EventName $name -SourceIdentifier $name
    }
    $problem = 'Check your default microphone and allow desktop apps to use it in Windows microphone settings.'
    $engine.SetInputToDefaultAudioDevice()
    # EOF also closes the microphone if the desktop process disappears.
    $inputPipe = [IO.StreamReader]::new([Console]::OpenStandardInput())
    $stop = $inputPipe.ReadLineAsync()
    $engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
    Send 'ready' $recognizer.Culture.Name
    while ($true) {
        if ($stop -and $stop.IsCompleted) {
            $engine.RecognizeAsyncStop()
            $stop = $null
        }
        $next = Wait-Event -Timeout 1
        if (!$next) { continue }
        Remove-Event -EventIdentifier $next.EventIdentifier
        if ($next.SourceIdentifier -eq 'RecognizeCompleted') {
            if ($next.SourceEventArgs.Error) { throw $next.SourceEventArgs.Error }
            break
        }
        if ($next.SourceIdentifier -eq 'SpeechRecognitionRejected') {
            Send 'unclear'
            continue
        }
        $text = $next.SourceEventArgs.Result.Text
        if ($next.SourceIdentifier -eq 'SpeechRecognized') { Send 'final' $text }
        else { Send 'partial' $text }
    }
} catch {
    Send 'error' $problem
    exit 1
} finally {
    Get-EventSubscriber | Unregister-Event
    if ($engine) { $engine.Dispose() }
}
