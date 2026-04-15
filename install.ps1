$ErrorActionPreference = "Stop"
$InstallDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Write-Step($msg) {
    Write-Host "`n>> $msg" -ForegroundColor Cyan
}

function Write-Ok($msg) {
    Write-Host "   [OK] $msg" -ForegroundColor Green
}

function Write-Err($msg) {
    Write-Host "   [ОШИБКА] $msg" -ForegroundColor Red
}

function Write-Warn($msg) {
    Write-Host "   [!] $msg" -ForegroundColor Yellow
}

Write-Host "`n========================================" -ForegroundColor Magenta
Write-Host "   YT Downloader — Установщик" -ForegroundColor Magenta
Write-Host "========================================`n" -ForegroundColor Magenta

Write-Step "Проверка Python 3..."
$PythonExe = $null
try {
    $PythonExe = (Get-Command python -ErrorAction Stop).Source
    $pyVer = & python --version 2>&1
    if ($pyVer -match "Python 3") {
        Write-Ok "Python найден: $pyVer ($PythonExe)"
    } else {
        Write-Err "Найден Python, но версия не 3.x: $pyVer"
        Write-Warn "Установите Python 3 с https://www.python.org/downloads/"
        Read-Host "Нажмите Enter для выхода"
        exit 1
    }
} catch {
    Write-Err "Python не найден в PATH"
    Write-Warn "Установите Python 3 с https://www.python.org/downloads/"
    Write-Warn "Убедитесь, что при установке отмечена галочка 'Add Python to PATH'"
    Read-Host "Нажмите Enter для выхода"
    exit 1
}

$PythonDir = Split-Path -Parent $PythonExe

Write-Step "Проверка Node.js..."
$NodeExe = $null
try {
    $NodeExe = (Get-Command node -ErrorAction Stop).Source
    $nodeVer = & node --version 2>&1
    Write-Ok "Node.js найден: $nodeVer ($NodeExe)"
} catch {
    Write-Err "Node.js не найден в PATH"
    Write-Warn "Установите Node.js с https://nodejs.org/"
    Read-Host "Нажмите Enter для выхода"
    exit 1
}

$NodeDir = Split-Path -Parent $NodeExe

Write-Step "Установка Python-зависимостей..."
try {
    & python -m pip install --upgrade pip 2>&1 | Out-Null
    Write-Ok "pip обновлён"
} catch {
    Write-Warn "Не удалось обновить pip, продолжаем..."
}

try {
    & python -m pip install "yt-dlp[default]" yt-dlp-ejs 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor DarkGray }
    Write-Ok "yt-dlp и yt-dlp-ejs установлены"
} catch {
    Write-Err "Ошибка установки yt-dlp: $_"
    Read-Host "Нажмите Enter для выхода"
    exit 1
}

Write-Step "Установка ffmpeg..."
try {
    & python -m pip install ffmpeg-downloader 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor DarkGray }
    Write-Ok "ffmpeg-downloader установлен"
} catch {
    Write-Err "Ошибка установки ffmpeg-downloader: $_"
    Read-Host "Нажмите Enter для выхода"
    exit 1
}

try {
    Write-Host "   Скачивание ffmpeg (это может занять несколько минут)..." -ForegroundColor DarkGray
    "y" | & python -m ffmpeg_downloader install 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor DarkGray }
    Write-Ok "ffmpeg установлен"
} catch {
    Write-Warn "ffmpeg может быть уже установлен или произошла ошибка: $_"
}

Write-Step "Создание автозапуска сервера..."
$StartupDir = [System.IO.Path]::Combine($env:APPDATA, "Microsoft\Windows\Start Menu\Programs\Startup")
$VbsPath = [System.IO.Path]::Combine($StartupDir, "yt-dlp-server.vbs")

$VbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.Run """$PythonExe"" ""$InstallDir\server.py""", 0, False
"@

try {
    if (-not (Test-Path $StartupDir)) {
        New-Item -ItemType Directory -Path $StartupDir -Force | Out-Null
    }
    Set-Content -Path $VbsPath -Value $VbsContent -Encoding ASCII
    Write-Ok "VBS-файл автозапуска создан: $VbsPath"
} catch {
    Write-Err "Не удалось создать файл автозапуска: $_"
}

Write-Step "Экспорт cookies из Firefox?"
Write-Host "   Это нужно для скачивания возрастных/приватных видео." -ForegroundColor DarkGray
Write-Host "   Firefox должен быть закрыт и вы должны быть залогинены в YouTube." -ForegroundColor DarkGray
$cookiesChoice = Read-Host "   Экспортировать cookies? (y/n)"

if ($cookiesChoice -eq "y" -or $cookiesChoice -eq "д") {
    $cookiesFile = Join-Path $InstallDir "cookies.txt"
    $ytdlpExe = Join-Path (Join-Path $PythonDir "Scripts") "yt-dlp.exe"
    if (-not (Test-Path $ytdlpExe)) {
        $ytdlpExe = "yt-dlp"
    }

    try {
        Write-Host "   Экспортируем cookies..." -ForegroundColor DarkGray
        & $ytdlpExe --cookies-from-browser firefox --cookies $cookiesFile --skip-download --js-runtimes node "https://www.youtube.com" 2>&1 | ForEach-Object { Write-Host "   $_" -ForegroundColor DarkGray }
        if (Test-Path $cookiesFile) {
            Write-Ok "Cookies экспортированы в $cookiesFile"
        } else {
            Write-Warn "Файл cookies не создан. Возможно, Firefox не был закрыт."
        }
    } catch {
        Write-Err "Ошибка экспорта cookies: $_"
        Write-Warn "Вы можете повторить позже вручную."
    }
} else {
    Write-Warn "Пропущено. Без cookies некоторые видео могут быть недоступны."
}

Write-Step "Запуск сервера..."
try {
    Start-Process -FilePath $PythonExe -ArgumentList """$InstallDir\server.py""" -WindowStyle Hidden
    Write-Ok "Сервер запущен на http://127.0.0.1:18756"
} catch {
    Write-Err "Не удалось запустить сервер: $_"
}

Write-Step "Установка расширения в Chrome..."
try {
    Start-Process "chrome" -ArgumentList "chrome://extensions"
    Write-Host ""
    Write-Host "   ============================================" -ForegroundColor Yellow
    Write-Host "   1. Включите 'Режим разработчика' (справа вверху)" -ForegroundColor Yellow
    Write-Host "   2. Нажмите 'Загрузить распакованное расширение'" -ForegroundColor Yellow
    Write-Host "   3. Выберите папку:" -ForegroundColor Yellow
    Write-Host "      $InstallDir" -ForegroundColor White
    Write-Host "   ============================================" -ForegroundColor Yellow
} catch {
    Write-Warn "Не удалось открыть Chrome. Откройте вручную: chrome://extensions"
    Write-Host "   Папка расширения: $InstallDir" -ForegroundColor White
}

Write-Host "`n========================================" -ForegroundColor Green
Write-Host "   Установка завершена!" -ForegroundColor Green
Write-Host "========================================`n" -ForegroundColor Green

Read-Host "Нажмите Enter для выхода"
