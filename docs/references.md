# Источники Garmin FIT

Для локального анализа использован **`@garmin/fitsdk` версии `21.223.0`**. Версия проверена в установленном пакете. В `package.json` проекта указан диапазон `^21.223.0`, поэтому при сравнении результатов важно сверять фактически установленную версию.

| Официальный источник | Что проверять |
| --- | --- |
| [FIT Protocol](https://developer.garmin.com/fit/protocol/) | Двоичная структура файла, определения сообщений, представление значений и контрольная сумма |
| [FIT Profile — раздел The FIT Profile в обзоре SDK](https://developer.garmin.com/fit/overview/) | Справочник сообщений, полей, типов, единиц и коэффициентов масштабирования. Полная таблица `Profile.xlsx` входит в дистрибутив FIT SDK. Garmin обновляет её с выпусками SDK |
| [Activity File](https://developer.garmin.com/fit/file-types/activity/) | Состав записи активности, сессии, круги и измерения |
| [Workout File](https://developer.garmin.com/fit/file-types/workout/) | Шаги плана и управление повторами |
| [Garmin FIT JavaScript SDK](https://github.com/garmin/fit-javascript-sdk) | Работа с потоком, параметры Decoder.read(), преобразование типов и раскрытие подполей |

Страницы Garmin могут описывать более свежий выпуск. Для воспроизведения [локального анализа](fit-format.md) использованы стандартные настройки декодера и профиль из установленного JavaScript SDK.
