## Терминология

FIT-файл представляет собой последовательность сообщений (messages).
Каждое сообщение содержит набор полей, описывающих определённую
сущность, событие или измерение.

В протоколе FIT различаются два вида сообщений:

- **Definition Message** — сообщение, описывающее структуру
  последующих данных: состав полей, их типы и размеры.
- **Data Message** — сообщение, содержащее непосредственно
  значения полей.

При декодировании Garmin JavaScript SDK группирует сообщения
по их типам.

| Термин | Название | Пример |
| --- | --- | --- |
| Message Type | Тип сообщения | `lap` |
| Message Group | Группа сообщений | `lapMesgs` |
| Message | Сообщение | `lapMesgs[0]` |
| Field | Поле | `totalDistance` |
| Value | Значение поля | `1000` |

Пример структуры декодированных данных:

```js
{
  messages: {
    lapMesgs: [
      {
        messageIndex: 0,
        totalDistance: 1000,
        intensity: 'warmup'
      },
      {
        messageIndex: 1,
        totalDistance: 957.14,
        intensity: 'warmup'
      }
    ]
  }
}
```

- workoutStep — что я планировала делать?
- lap — где часы зафиксировали границы кругов?
- split — на какие смысловые отрезки Garmin разделил тренировку?
- record — что происходило в каждый момент времени?

### Иерархия данных

- `messages` — контейнер сообщений.
    - `lapMesgs` — группа сообщений одного типа.
        - `lapMesgs[0]` — отдельное сообщение.
            - `totalDistance` — поле сообщения.
            - `1000` — значение поля.

Термин «группа сообщений» используется в документации проекта
для обозначения массивов, сформированных SDK, и не является
отдельной структурной единицей протокола FIT.

В исходном бинарном FIT-файле сообщения располагаются
последовательно. Группировка и вложенность, представленные
в данной документации, являются результатом декодирования.

Источник: [FIT Protocol](https://developer.garmin.com/fit/protocol/).

# Схема результата `decoder.read()`

Справочник для одного локального FIT-файла, декодированного [Garmin JavaScript SDK](references.md) 21.223.0 с настройками по умолчанию. Проверены все 2580 сообщений в 21 группах. В интерфейсах сообщений 267 полей с учётом повторений между типами, из них 48 необязательных.

- Начните с `DecoderReadResult` и `Messages`. Далее интерфейсы идут в порядке ключей `messages`. Все блоки TypeScript образуют одну схему.
- Знак `?` означает, что ключ отсутствует хотя бы в одном сообщении группы. Обязательность описывает только этот файл. Для группы из одного сообщения она не даёт гарантии для других файлов.
- Типы отражают результат JavaScript после масштабирования и раскрытия подполей. Например, числовой код может остаться числом или получить строковое имя. В массиве границ зон мощности `null` занимает позицию отсутствующего значения.
- Единицы взяты из профиля установленного SDK и приведены для каждого элемента массива. Для ЧСС, пороговой мощности и числовых отметок времени единицы также указаны по смыслу величины, когда в профиле они не подписаны. ЧСС — частота сердечных сокращений.
- Для `Date` единица времени FIT — секунда. Разность двух дат JavaScript выражена в миллисекундах. Поле `localTimestamp` осталось числом.
- Массив ошибок пуст. Тип `unknown[]` сохраняет форму массива без предположений о содержимом ошибки. Значения полей и примеры персональных данных опущены.

[Связи сообщений и анализ дистанции](fit-format.md)

## Результат декодирования

```ts
interface DecoderReadResult {
  messages: Messages; // Сообщения по группам
  profileVersion: ProfileVersion; // Версия профиля из заголовка FIT
  errors: unknown[]; // Ошибки декодирования
}

interface ProfileVersion {
  major: number; // Старшая часть версии профиля
  minor: number; // Младшая часть версии профиля
}

interface Messages {
  fileIdMesgs: FileIdMesg[]; // Идентификация файла
  fileCreatorMesgs: FileCreatorMesg[]; // Создатель файла
  activityMesgs: ActivityMesg[]; // Итоги активности
  sessionMesgs: SessionMesg[]; // Сессии
  timeInZoneMesgs: TimeInZoneMesg[]; // Время в зонах
  lapMesgs: LapMesg[]; // Круги
  splitMesgs: SplitMesg[]; // Отрезки
  splitSummaryMesgs: SplitSummaryMesg[]; // Сводки по типам отрезков
  timestampCorrelationMesgs: TimestampCorrelationMesg[]; // Сопоставление шкал времени
  eventMesgs: EventMesg[]; // События
  deviceInfoMesgs: DeviceInfoMesg[]; // Сведения об устройствах
  deviceSettingsMesgs: DeviceSettingsMesg[]; // Настройки устройства
  userProfileMesgs: UserProfileMesg[]; // Профиль пользователя
  sportMesgs: SportMesg[]; // Спортивный профиль
  trainingSettingsMesgs: TrainingSettingsMesg[]; // Целевые параметры тренировки
  zonesTargetMesgs: ZonesTargetMesg[]; // Настройки расчёта зон
  trainingFileMesgs: TrainingFileMesg[]; // Сведения о файле тренировки
  workoutMesgs: WorkoutMesg[]; // План тренировки
  workoutStepMesgs: WorkoutStepMesg[]; // Шаги плана (описывает, что было запланировано)
  recordMesgs: RecordMesg[]; // Измерения
  batteryMesgs: BatteryMesg[]; // Заряд батареи
}
```

## Идентификация файла · `fileIdMesgs`

```ts
interface FileIdMesg {
  serialNumber: number; // Серийный номер устройства
  timeCreated: Date; // Время создания файла
  manufacturer: string; // Производитель устройства
  product: number; // Код модели устройства
  type: string; // Тип файла
  garminProduct: string; // Модель по справочнику Garmin
}
```

## Создатель файла · `fileCreatorMesgs`

```ts
interface FileCreatorMesg {
  softwareVersion: number; // Версия программного обеспечения
}
```

## Итоги активности · `activityMesgs`

```ts
interface ActivityMesg {
  timestamp: Date; // Время сообщения
  totalTimerTime: number; // Время работы таймера, с
  localTimestamp: number; // Локальная отметка времени FIT, с
  numSessions: number; // Количество сессий
  type: string; // Тип активности
  event: string; // Событие
  eventType: string; // Тип события
}
```

## Сессии · `sessionMesgs`

```ts
interface SessionMesg {
  timestamp: Date; // Время сообщения, с
  startTime: Date; // Начало периода
  totalElapsedTime: number; // Полная длительность с учётом пауз, с
  totalTimerTime: number; // Время работы таймера, с
  totalDistance: number; // Дистанция за период, м
  totalCycles: number; // Число циклов движения, циклы
  totalWork: number; // Выполненная механическая работа, Дж
  sportProfileName: string; // Название спортивного профиля
  enhancedAvgSpeed: number; // Средняя скорость в расширенном поле, м/с
  enhancedMaxSpeed: number; // Максимальная скорость в расширенном поле, м/с
  enhancedAvgAltitude: number; // Средняя высота в расширенном поле, м
  trainingLoadPeak: number; // Пиковая тренировочная нагрузка
  messageIndex: number; // Индекс сообщения
  totalCalories: number; // Суммарный расход энергии, ккал
  avgPower: number; // Средняя мощность, Вт
  maxPower: number; // Максимальная мощность, Вт
  firstLapIndex: number; // Индекс первого круга
  numLaps: number; // Количество кругов
  normalizedPower: number; // Нормализованная мощность, Вт
  avgVerticalOscillation: number; // Среднее вертикальное колебание, мм
  avgStanceTime: number; // Среднее время контакта с опорой, мс
  numSegmentLaps: number; // Количество прохождений сегментов
  avgVerticalRatio: number; // Среднее отношение вертикального колебания к длине шага, %
  avgStepLength: number; // Средняя длина шага, мм
  metabolicCalories: number; // Метаболический расход энергии, ккал
  event: string; // Событие
  eventType: string; // Тип события
  sport: string; // Вид спорта
  subSport: string; // Разновидность спортивной активности
  avgHeartRate: number; // Средняя ЧСС, уд/мин
  maxHeartRate: number; // Максимальная ЧСС, уд/мин
  avgCadence: number; // Средняя частота циклов, об/мин
  maxCadence: number; // Максимальная частота циклов, об/мин
  totalTrainingEffect: number; // Общий тренировочный эффект
  trigger: string; // Причина завершения сессии
  minHeartRate: number; // Минимальная ЧСС, уд/мин
  avgFractionalCadence: number; // Дробная часть средней частоты циклов, об/мин
  maxFractionalCadence: number; // Дробная часть максимальной частоты циклов, об/мин
  totalAnaerobicTrainingEffect: number; // Анаэробный тренировочный эффект
  workoutFeel: number; // Субъективное самочувствие
  workoutRpe: number; // Субъективная оценка усилия
  totalStrides: number; // Количество беговых циклов, беговые циклы
  avgRunningCadence: number; // Средняя частота беговых циклов, беговых циклов/мин
  maxRunningCadence: number; // Максимальная частота беговых циклов, беговых циклов/мин
}
```

## Время в зонах · `timeInZoneMesgs`

```ts
interface TimeInZoneMesg {
  timestamp?: Date; // Время сообщения, с
  timeInHrZone: number[]; // Время в каждой зоне ЧСС, с
  timeInPowerZone?: number[]; // Время в каждой зоне мощности, с
  powerZoneHighBoundary?: (number | null)[]; // Верхние границы зон мощности, Вт
  referenceMesg: string; // Тип связанного сообщения
  referenceIndex: number; // Индекс связанного сообщения
  functionalThresholdPower?: number; // Функциональная пороговая мощность, Вт
  hrZoneHighBoundary?: number[]; // Верхние границы зон ЧСС, уд/мин
  hrCalcType?: string; // Способ расчёта зон ЧСС
  maxHeartRate?: number; // Максимальная ЧСС, уд/мин
  restingHeartRate?: number; // ЧСС в покое, уд/мин
  thresholdHeartRate?: number; // Пороговая ЧСС, уд/мин
  pwrCalcType?: string; // Способ расчёта зон мощности
}
```

## Круги · `lapMesgs`

```ts
interface LapMesg {
  timestamp: Date; // Время сообщения, с
  startTime: Date; // Начало периода
  totalElapsedTime: number; // Полная длительность с учётом пауз, с
  totalTimerTime: number; // Время работы таймера, с
  totalDistance: number; // Дистанция за период, м
  totalCycles: number; // Число циклов движения, циклы
  totalWork: number; // Выполненная механическая работа, Дж
  enhancedAvgSpeed: number; // Средняя скорость в расширенном поле, м/с
  enhancedMaxSpeed: number; // Максимальная скорость в расширенном поле, м/с
  messageIndex: number; // Индекс сообщения
  totalCalories: number; // Суммарный расход энергии, ккал
  avgPower: number; // Средняя мощность, Вт
  maxPower: number; // Максимальная мощность, Вт
  normalizedPower: number; // Нормализованная мощность, Вт
  wktStepIndex?: number; // Индекс шага плана тренировки
  avgVerticalOscillation: number; // Среднее вертикальное колебание, мм
  avgStanceTime: number; // Среднее время контакта с опорой, мс
  avgVerticalRatio: number; // Среднее отношение вертикального колебания к длине шага, %
  avgStepLength: number; // Средняя длина шага, мм
  metabolicCalories: number; // Метаболический расход энергии, ккал
  event: string; // Событие
  eventType: string; // Тип события
  avgHeartRate: number; // Средняя ЧСС, уд/мин
  maxHeartRate: number; // Максимальная ЧСС, уд/мин
  avgCadence: number; // Средняя частота циклов, об/мин
  maxCadence: number; // Максимальная частота циклов, об/мин
  intensity: string; // Роль этапа тренировки
  lapTrigger: string; // Причина завершения круга
  sport: string; // Вид спорта
  subSport: string; // Разновидность спортивной активности
  avgFractionalCadence: number; // Дробная часть средней частоты циклов, об/мин
  maxFractionalCadence: number; // Дробная часть максимальной частоты циклов, об/мин
  totalStrides: number; // Количество беговых циклов, беговые циклы
  avgRunningCadence: number; // Средняя частота беговых циклов, беговых циклов/мин
  maxRunningCadence: number; // Максимальная частота беговых циклов, беговых циклов/мин
}
```

## Отрезки · `splitMesgs`

```ts
interface SplitMesg {
  timestamp: Date; // Время сообщения, с
  totalElapsedTime: number; // Полная длительность с учётом пауз, с
  totalTimerTime: number; // Время работы таймера, с
  totalDistance: number; // Дистанция за период, м
  avgSpeed: number; // Средняя скорость, м/с
  startTime: Date; // Начало периода
  maxSpeed: number; // Максимальная скорость, м/с
  endTime: Date; // Конец периода
  totalCalories: number; // Суммарный расход энергии, ккал
  messageIndex: number; // Индекс сообщения
  avgCadence: number; // Средняя частота циклов, об/мин
  maxCadence: number; // Максимальная частота циклов, об/мин
  avgPower: number; // Средняя мощность, Вт
  maxPower: number; // Максимальная мощность, Вт
  metabolicCalories: number; // Метаболический расход энергии, ккал
  splitType: string; // Тип отрезка
  sport: string; // Вид спорта
  subSport: string; // Разновидность спортивной активности
  avgHeartRate: number; // Средняя ЧСС, уд/мин
  maxHeartRate: number; // Максимальная ЧСС, уд/мин
  minHeartRate: number; // Минимальная ЧСС, уд/мин
  avgRunningCadence: number; // Средняя частота беговых циклов, беговых циклов/мин
  maxRunningCadence: number; // Максимальная частота беговых циклов, беговых циклов/мин
  avgVerticalOscillation?: number; // Среднее вертикальное колебание, мм
  avgVerticalRatio?: number; // Среднее отношение вертикального колебания к длине шага, %
  avgStanceTime?: number; // Среднее время контакта с опорой, мс
  avgStepLength?: number; // Средняя длина шага, мм
  normalizedPower?: number; // Нормализованная мощность, Вт
  firstLapIndex?: number; // Индекс первого круга
  numLaps?: number; // Количество кругов
}
```

## Сводки по типам отрезков · `splitSummaryMesgs`

```ts
interface SplitSummaryMesg {
  timestamp: Date; // Время сообщения, с
  totalTimerTime: number; // Время работы таймера, с
  totalDistance: number; // Дистанция за период, м
  avgSpeed: number; // Средняя скорость, м/с
  maxSpeed: number; // Максимальная скорость, м/с
  totalCalories: number; // Суммарный расход энергии, ккал
  maxDistance: number; // Наибольшая дистанция одного отрезка, м
  startTime: Date; // Начало периода
  messageIndex: number; // Индекс сообщения
  numSplits: number; // Количество отрезков данного типа
  avgCadence: number; // Средняя частота циклов, об/мин
  maxCadence: number; // Максимальная частота циклов, об/мин
  avgVerticalOscillation?: number; // Среднее вертикальное колебание, мм
  avgVerticalRatio?: number; // Среднее отношение вертикального колебания к длине шага, %
  avgStanceTime?: number; // Среднее время контакта с опорой, мс
  avgStepLength?: number; // Средняя длина шага, мм
  avgPower: number; // Средняя мощность, Вт
  maxPower: number; // Максимальная мощность, Вт
  normalizedPower: number; // Нормализованная мощность, Вт
  metabolicCalories: number; // Метаболический расход энергии, ккал
  splitType: string; // Тип отрезка
  avgHeartRate: number; // Средняя ЧСС, уд/мин
  maxHeartRate: number; // Максимальная ЧСС, уд/мин
}
```

## Сопоставление шкал времени · `timestampCorrelationMesgs`

```ts
interface TimestampCorrelationMesg {
  timestamp: Date; // Время сообщения, с
  systemTimestamp: Date; // Системное время устройства, с
  localTimestamp: number; // Локальная отметка времени FIT, с
}
```

## События · `eventMesgs`

```ts
interface EventMesg {
  timestamp: Date; // Время сообщения, с
  data: number; // Данные события до интерпретации подполей
  event: string; // Событие
  eventType: string; // Тип события
  eventGroup: number; // Номер группы событий
  timerTrigger: string; // Причина переключения таймера
}
```

## Сведения об устройствах · `deviceInfoMesgs`

```ts
interface DeviceInfoMesg {
  timestamp: Date; // Время сообщения, с
  serialNumber?: number; // Серийный номер устройства
  manufacturer?: string; // Производитель устройства
  product?: number; // Код модели устройства
  softwareVersion?: number; // Версия программного обеспечения
  deviceIndex: string | number; // Индекс устройства или его символьное обозначение
  sourceType: string; // Источник данных устройства
  garminProduct?: string; // Модель по справочнику Garmin
  deviceType?: number; // Код типа устройства
  localDeviceType?: string | number; // Тип локального устройства или его код
  batteryStatus?: string; // Категория состояния батареи
  antNetwork?: string; // Сеть ANT
  batteryLevel?: number; // Уровень заряда батареи, %
  bleDeviceType?: string; // Тип устройства Bluetooth Low Energy
}
```

## Настройки устройства · `deviceSettingsMesgs`

```ts
interface DeviceSettingsMesg {
  utcOffset: number; // Смещение системного времени для получения UTC, с
  timeOffset: number[]; // Временные смещения для часовых поясов, с
  autoActivityDetect: number; // Маска автоматически распознаваемых активностей
  autosyncMinSteps: number; // Минимальное число шагов для автосинхронизации, шаги
  autosyncMinTime: number; // Минимальный интервал автосинхронизации, мин
  activeTimeZone: number; // Индекс активного часового пояса
  timeMode: string[]; // Форматы отображения времени по поясам
  timeZoneOffset: number[]; // Смещения часовых поясов относительно UTC, ч
  backlightMode: string; // Режим подсветки
  activityTrackerEnabled: number; // Числовой флаг отслеживания активности
  moveAlertEnabled: number; // Числовой флаг напоминаний о движении
  dateMode: string; // Формат отображения даты
  mountingSide: string; // Сторона ношения устройства
  lactateThresholdAutodetectEnabled: number; // Числовой флаг автоопределения лактатного порога
  tapInterface: string; // Режим управления касаниями
  tapSensitivity: string; // Чувствительность к касаниям
}
```

## Профиль пользователя · `userProfileMesgs`

```ts
interface UserProfileMesg {
  wakeTime: number; // Время пробуждения от начала суток, с
  sleepTime: number; // Время отхода ко сну от начала суток, с
  diveCount: number; // Счётчик погружений
  weight: number; // Масса тела, кг
  gender: string; // Пол пользователя
  height: number; // Рост, м
  language: string; // Язык интерфейса
  elevSetting: string; // Система единиц высоты над уровнем моря
  weightSetting: string; // Система единиц массы
  restingHeartRate: number; // ЧСС в покое, уд/мин
  hrSetting: string; // Формат отображения ЧСС
  speedSetting: string; // Формат отображения скорости
  distSetting: string; // Система единиц расстояния
  activityClass: number; // Класс физической активности
  positionSetting: string; // Формат координат
  temperatureSetting: string; // Шкала температуры
  heightSetting: string; // Система единиц роста
  depthSetting: string; // Система единиц глубины
}
```

## Спортивный профиль · `sportMesgs`

```ts
interface SportMesg {
  name: string; // Название спортивного профиля
  sport: string; // Вид спорта
  subSport: string; // Разновидность спортивной активности
}
```

## Целевые параметры тренировки · `trainingSettingsMesgs`

```ts
interface TrainingSettingsMesg {
  targetDistance: number; // Целевая дистанция, м
  preciseTargetSpeed: number; // Целевая скорость повышенной точности, м/с
  targetSpeed: number; // Целевая скорость, м/с
}
```

## Настройки расчёта зон · `zonesTargetMesgs`

```ts
interface ZonesTargetMesg {
  functionalThresholdPower: number; // Функциональная пороговая мощность, Вт
  thresholdHeartRate: number; // Пороговая ЧСС, уд/мин
  hrCalcType: string; // Способ расчёта зон ЧСС
  pwrCalcType: string; // Способ расчёта зон мощности
}
```

## Сведения о файле тренировки · `trainingFileMesgs`

```ts
interface TrainingFileMesg {
  timestamp: Date; // Время сообщения
  serialNumber: number; // Серийный номер устройства
  timeCreated: Date; // Время создания файла
  manufacturer: string; // Производитель устройства
  product: number; // Код модели устройства
  type: string; // Тип файла
  garminProduct: string; // Модель по справочнику Garmin
}
```

## План тренировки · `workoutMesgs`

```ts
interface WorkoutMesg {
  capabilities: string; // Возможности, необходимые для тренировки
  wktName: string; // Название тренировки
  numValidSteps: number; // Число действительных шагов плана
  sport: string; // Вид спорта
  subSport: string; // Разновидность спортивной активности
}
```

## Шаги плана · `workoutStepMesgs`

```ts
interface WorkoutStepMesg {
  durationValue: number; // Параметр завершения шага, мс для time или индекс для повтора
  targetValue: number; // Параметр цели, для повтора — число выполнений
  notes?: string; // Примечания к шагу
  secondaryTargetValue?: number; // Параметр дополнительной цели
  messageIndex: number; // Индекс сообщения
  weightDisplayUnit?: string; // Единица отображения веса
  durationType: string; // Условие завершения шага
  targetType?: string; // Тип основной цели
  intensity?: string; // Роль этапа тренировки
  secondaryTargetType?: string; // Тип дополнительной цели
  durationTime?: number; // Длительность временного шага, с
  durationStep?: number; // Индекс первого шага повторяемого блока
  repeatSteps?: number; // Число выполнений блока
}
```

## Измерения · `recordMesgs`

```ts
interface RecordMesg {
  timestamp: Date; // Время сообщения, с
  distance: number; // Накопленная дистанция, м
  enhancedSpeed: number; // Скорость в момент записи, м/с
  power: number; // Мощность в момент записи, Вт
  cycleLength16?: number; // Длина цикла движения, м
  heartRate: number; // Частота сердечных сокращений, уд/мин
  cadence: number; // Частота циклов движения, об/мин
  activityType: string; // Тип движения в момент записи
  fractionalCadence: number; // Дробная часть частоты циклов, об/мин
  accumulatedPower?: number; // Накопленная сумма показаний мощности, Вт
  verticalOscillation?: number; // Вертикальное колебание, мм
  verticalRatio?: number; // Отношение вертикального колебания к длине шага, %
  stepLength?: number; // Длина шага, мм
  stanceTime?: number; // Время контакта с опорой, мс
}
```

## Заряд батареи · `batteryMesgs`

```ts
interface BatteryMesg {
  timestamp: Date; // Время сообщения
  capacity: number; // Остаточная ёмкость батареи, %
}
```
