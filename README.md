# YT Downloader

Chrome-расширение для скачивания видео с YouTube в любом качестве (до 4K) с автоматическим объединением видео и аудио дорожек.

## Как это работает

- **Расширение** добавляет кнопку "Скачать" на страницу YouTube
- При нажатии показывает доступные форматы (1080p, 720p, 4K и т.д.)
- **Локальный сервер** использует [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org/) для скачивания и объединения видео+аудио в готовый MP4-файл

## Требования

- Windows 10/11
- [Python 3.10+](https://www.python.org/downloads/) (с галочкой "Add to PATH")
- [Node.js 20+](https://nodejs.org/)
- Google Chrome / Chromium-based браузер

## Установка

1. Скачайте или клонируйте репозиторий:
   ```
   git clone https://github.com/stillmvd/yt-downloader-ext.git
   ```

2. Запустите `install.bat` — установщик сделает всё автоматически:
   - Установит yt-dlp, ffmpeg и зависимости
   - Настроит автозапуск сервера при старте Windows
   - Предложит экспортировать cookies из Firefox (опционально)
   - Откроет Chrome для установки расширения

3. В Chrome на странице `chrome://extensions`:
   - Включите **Режим разработчика** (переключатель справа вверху)
   - Нажмите **Загрузить распакованное расширение**
   - Выберите папку `yt-downloader-ext`

## Использование

Откройте любое видео на YouTube — кнопка **Скачать** появится в ряду кнопок под видео. Нажмите, выберите формат — файл скачается через стандартный диалог браузера.

## Cookies (опционально)

Некоторые видео требуют авторизации. Если при скачивании появляется ошибка "Sign in to confirm you're not a bot", экспортируйте cookies:

```
yt-dlp --cookies-from-browser firefox --cookies cookies.txt --skip-download "https://www.youtube.com"
```

## Структура

| Файл | Описание |
|------|----------|
| `install.bat` | Запуск установщика |
| `install.ps1` | Установщик (зависимости, автозапуск, cookies) |
| `server.py` | Локальный сервер (yt-dlp + ffmpeg, порт 18756) |
| `manifest.json` | Манифест Chrome-расширения (Manifest V3) |
| `content.js` | UI: кнопка и панель форматов на YouTube |
| `styles.css` | Стили расширения |
| `background.js` | Service worker для запросов к серверу |
| `start-server.bat` | Ручной запуск сервера |

## Лицензия

MIT
