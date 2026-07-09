# mini-pi

Mini orquestador de agente de código desde cero.

## Requisitos

- Node.js 18+
- API key de DeepSeek

## Configuración

```bash
export DEEPSEEK_API_KEY=sk-tu-key
```

O crea `~/.pi/agent/auth.json` con:

```json
{ "deepseek": { "type": "api_key", "key": "sk-tu-key" } }
```

## Uso

```bash
mini-pi "tu mensaje"
mini-pi --plan "tarea compleja"
```
