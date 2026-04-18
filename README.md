# SEO Generator — Тестовое задание

**Стек:** NestJS · TypeScript · Flowise · Axios  
**Эндпоинт:** `POST /api/generate-seo`

---

## Архитектура

```
Клиент
  │
  ▼  POST /api/generate-seo  (NDJSON stream)
NestJS Controller  (seo.controller.ts)
  │
  ▼  валидированный DTO
FlowiseService  (flowise.service.ts)
  │
  ▼  POST /api/v1/prediction/{chatflowId}
Flowise Instance
  │
  ├── PromptTemplate  ({product_name}, {category}, {keywords})
  ├── ChatOpenAI      (gpt-4o-mini, temp=0.3)
  └── StructuredOutputParser  (JSON Schema)
```

---

## Быстрый старт

### 1. Клонировать и установить зависимости

```bash
git clone <repo>
cd seo-generator
npm install
```

### 2. Настроить окружение

```bash
cp .env.example .env
```

Заполнить `.env`:

| Переменная | Описание | По умолчанию |
|---|---|---|
| `FLOWISE_BASE_URL` | URL вашего инстанса Flowise | `http://localhost:3000` |
| `FLOWISE_CHATFLOW_ID` | UUID чатфлоу из Flowise UI → API Endpoint | **обязательно** |
| `FLOWISE_API_KEY` | Bearer-токен, если Flowise требует авторизацию | пусто |
| `REQUEST_TIMEOUT_MS` | Таймаут вызова Flowise в мс | `30000` |
| `PORT` | Порт NestJS | `4000` |

### 3. Импортировать чатфлоу в Flowise

1. Открыть Flowise UI → **Add New** → **Load Chatflow**
2. Выбрать файл `flowise/seo-generator-flow.json`
3. В ноде **ChatOpenAI** добавить OpenAI credential
4. **Сохранить** и скопировать UUID чатфлоу из **API Endpoint**
5. Вставить UUID в `FLOWISE_CHATFLOW_ID` в `.env`

### 4. Запустить

```bash
# режим разработки (hot reload)
npm run start:dev

# продакшн
npm run build && npm start
```

---

## API

### `POST /api/generate-seo`

**Тело запроса (JSON):**

```json
{
  "product_name": "Sony WH-1000XM5",
  "category": "Беспроводные наушники",
  "keywords": ["наушники с шумоподавлением", "sony наушники", "премиум аудио"]
}
```

`keywords` также принимается как строка через запятую: `"шумоподавление, sony, аудио"`.

**Ответ — NDJSON стрим** (`Content-Type: application/x-ndjson`):

Каждая строка — отдельный JSON-объект. Читать до закрытия соединения.

```jsonl
{"type":"chunk","data":"Generating SEO content…"}
{"type":"chunk","data":""}
{"type":"result","data":{"title":"Sony WH-1000XM5 — Лучшие наушники с шумоподавлением","meta_description":"Студийное звучание и лидирующее в отрасли шумоподавление. Sony WH-1000XM5 — 30 ч работы, бесплатная доставка. Заказать сейчас.","h1":"Беспроводные наушники Sony WH-1000XM5 с шумоподавлением","description":"Sony WH-1000XM5 устанавливают новый стандарт премиального звука благодаря лидирующему шумоподавлению и поддержке Hi-Res Audio через кодек LDAC. До 30 часов работы и облегчённая конструкция обеспечивают комфорт весь день — для работы, путешествий и отдыха.","bullets":["Блокирует шум с лидирующим в отрасли шумоподавлением","Передаёт Hi-Res Audio через кодек LDAC","Работает весь день — аккумулятор на 30 часов","Подключается к двум устройствам одновременно","Складывается плоско для удобного хранения"]}}
```

**Строки с ошибками** (всегда имеют `type: "error"`):

| `code` | Причина |
|---|---|
| `FLOWISE_TIMEOUT` | Flowise не ответил в течение `REQUEST_TIMEOUT_MS` |
| `EMPTY_RESPONSE` | Flowise вернул пустое тело |
| `INVALID_JSON` | Вывод LLM не удалось распарсить как корректный SEO JSON |
| `INTERNAL_ERROR` | Любая другая серверная ошибка |

---

## Пример curl

```bash
curl -sN -X POST http://localhost:4000/api/generate-seo \
  -H "Content-Type: application/json" \
  -d '{
    "product_name": "Sony WH-1000XM5",
    "category": "Беспроводные наушники",
    "keywords": ["наушники с шумоподавлением", "sony наушники"]
  }'
```

---

## Архитектурные решения

### Параметры промпта

| Параметр | Значение | Обоснование |
|---|---|---|
| Temperature | `0.3` | Достаточно низкая для детерминированной JSON-структуры; допускает лёгкую вариативность в текстах |
| Max tokens | `1000` | SEO-вывод компактный (~300 токенов); запас без лишних трат квоты |
| Модель | `gpt-4o-mini` | Хорошо следует инструкциям для JSON при низкой стоимости; замените на `gpt-4o` для более высокого качества |
| Autofix parser | `true` | Если первый вызов LLM вернул кривой JSON, Flowise делает повторный вызов с корректирующим промптом — устраняет большинство случайных ошибок форматирования |

### Почему temperature 0.3, а не 0?

Temperature `0` максимизирует консистентность, но даёт однообразные тексты для разных товаров. `0.3` сохраняет стабильную JSON-структуру, при этом заголовки и буллеты звучат естественно — именно это нужно SEO-контенту.

### Подход к стримингу

Flowise `LLMChain` не поддерживает потоковую передачу на уровне токенов через Prediction API — результат возвращается целиком после завершения цепочки. Чтобы клиент получал живое соединение и не получал silent timeout:

1. Устанавливаем `Transfer-Encoding: chunked` и начинаем стримить сразу.
2. Каждые 2 секунды отправляем keep-alive heartbeat.
3. Отправляем финальную строку `result`, когда Flowise ответил.

При использовании нод Flowise с нативным стримингом (например, `ConversationChain` с `streaming: true`) — заменить axios-вызов на `responseType: 'stream'` и пробрасывать токены напрямую клиенту.

### Стратегия обработки ошибок

| Сценарий | Детекция | Ответ |
|---|---|---|
| Таймаут сети | `axios.code === 'ECONNABORTED'` | `FLOWISE_TIMEOUT` с подсказкой увеличить `REQUEST_TIMEOUT_MS` |
| Flowise вернул `""` | Проверка `!raw.trim()` | `EMPTY_RESPONSE` — сигнал проверить чатфлоу |
| LLM вернул текст вместо JSON | `JSON.parse` выбрасывает исключение | `INVALID_JSON` — включает сырой вывод LLM для отладки |
| Отсутствуют обязательные поля | Type guard `isSeoResult()` | `INVALID_JSON` — ловит частичные выводы |
| Markdown-обёртки (\`\`\`json) | Regex-зачистка до парсинга | Обрабатывается прозрачно, ошибкой не считается |

### Почему NDJSON, а не SSE?

Server-Sent Events требуют `EventSource` на клиенте и специфический формат `text/event-stream`. NDJSON работает с любым HTTP-клиентом (`curl -N`, `fetch`, `axios`) и тривиально парсится: разбить по `\n`, на каждой строке вызвать `JSON.parse`. Для одиночного запроса генерации NDJSON строго проще.
