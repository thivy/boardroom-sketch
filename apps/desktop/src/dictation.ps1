$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

function Send($type, $text = '') {
    [Console]::WriteLine((@{ type = $type; text = $text } | ConvertTo-Json -Compress))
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
