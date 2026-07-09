# mini-pi

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](https://nodejs.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](https://github.com/cubasmx/mini-pi/pulls)

> Mini orquestador de agente de código — el corazón de un coding agent desde cero.

Conecta un LLM (DeepSeek) con herramientas del sistema (leer archivos, escribir, bash) en un loop agente-herramienta. Sin frameworks, sin dependencias, solo Node.js y fetch nativo.

---

## Instalación

```bash
# Desde GitHub
npm install -g https://github.com/cubasmx/mini-pi.git

# O directo
git clone https://github.com/cubasmx/mini-pi.git
cd mini-pi
npm link
```

## Configuración

Necesitas una API key de DeepSeek. Puedes ponerla de dos formas:

**Variable de entorno:**
```bash
export DEEPSEEK_API_KEY=sk-tu-key
```

**O en `~/.pi/agent/auth.json`:**
```json
{
  "deepseek": {
    "type": "api_key",
    "key": "sk-tu-key"
  }
}
```

## Uso

### Modo normal
```bash
mini-pi "lista los archivos del directorio actual"
```

### Modo plan
El modelo genera un plan paso a paso y pide aprobación antes de ejecutar:
```bash
mini-pi --plan "crea un proyecto web básico con index.html y style.css"
```

### Modo interactivo
```bash
mini-pi
```

Dentro del modo interactivo puedes usar:
```
> /plan <tarea>    ← modo plan desde interactivo
> salir            ← salir
```

## Ejemplos

```bash
# Leer un archivo
mini-pi "muéstrame el contenido de package.json"

# Crear archivos
mini-pi "crea un archivo README.md con una descripción del proyecto"

# Ejecutar comandos
mini-pi "dime cuánto espacio en disco queda"

# Tarea compleja con plan
mini-pi --plan "analiza el código de este proyecto y sugiere mejoras"
```

## Cómo funciona

mini-pi implementa el **loop agente-herramienta** en ~120 líneas de código:

```
  Usuario → LLM → ¿quiere usar una herramienta?
                      ├── Sí → la ejecuta → resultado → LLM → (vuelve)
                      └── No → responde directamente → fin
```

### Componentes

| Componente | Descripción |
|-----------|-------------|
| **System prompt** | Le dice al modelo cómo comportarse y qué herramientas tiene |
| **Tools** | `read`, `write`, `bash` — el modelo las invoca cuando necesita |
| **Loop** | Modelo → ejecuta herramientas → modelo → ... hasta respuesta directa |
| **Historial** | Cada interacción se agrega a `messages` para que el modelo tenga contexto |
| **Modo plan** | Fase separada donde el modelo solo genera un plan sin ejecutar nada |

### Tools disponibles

| Tool | Descripción |
|------|-------------|
| `read` | Lee el contenido de un archivo (máx 10k chars) |
| `write` | Escribe contenido en un archivo |
| `bash` | Ejecuta un comando en la terminal |

## Licencia

GNU General Public License v3.0 — ver [LICENSE](LICENSE).

Hecho por [Julio Cubas](https://github.com/cubasmx).
