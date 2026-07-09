#!/usr/bin/env node
/**
 * orquestador-simple.js
 * Un mini "pi" desde cero — el corazón de un agente de código
 *
 * Cómo usarlo:
 *   mini-pi "haz algo"
 *   mini-pi --plan "haz algo"    ← modo plan
 *
 * Usa la API key de DeepSeek desde ~/.pi/agent/auth.json
 * o la variable de entorno DEEPSEEK_API_KEY
 */

const fs = require("fs");
const path = require("path");
const readline = require("readline");

// ─── CONFIG ─────────────────────────────────────────────────

function getApiKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  try {
    const authPath = path.join(process.env.HOME || "~", ".pi", "agent", "auth.json");
    const auth = JSON.parse(fs.readFileSync(authPath, "utf-8"));
    if (auth.deepseek?.key) return auth.deepseek.key;
  } catch {}
  throw new Error("No se encontró API key de DeepSeek");
}

const DEEPSEEK_KEY = getApiKey();
const MODEL = "deepseek-chat";

// ─── HERRAMIENTAS ───────────────────────────────────────────

const tools = [
  {
    name: "read",
    description: "Lee el contenido de un archivo",
    parameters: {
      type: "object", properties: {
        path: { type: "string", description: "Ruta del archivo" }
      }, required: ["path"]
    },
    execute: async ({ path }) => {
      try {
        const content = fs.readFileSync(path, "utf-8");
        return { success: true, content: content.slice(0, 10000) };
      } catch (e) { return { success: false, error: e.message }; }
    }
  },
  {
    name: "write",
    description: "Escribe contenido en un archivo",
    parameters: {
      type: "object", properties: {
        path: { type: "string", description: "Ruta del archivo" },
        content: { type: "string", description: "Contenido a escribir" }
      }, required: ["path", "content"]
    },
    execute: async ({ path, content }) => {
      try {
        fs.writeFileSync(path, content, "utf-8");
        return { success: true };
      } catch (e) { return { success: false, error: e.message }; }
    }
  },
  {
    name: "bash",
    description: "Ejecuta un comando en la terminal",
    parameters: {
      type: "object", properties: {
        command: { type: "string", description: "Comando" },
        timeout: { type: "number", description: "Timeout segundos" }
      }, required: ["command"]
    },
    execute: async ({ command, timeout = 10 }) => {
      const { execSync } = require("child_process");
      try {
        const output = execSync(command, { encoding: "utf-8", timeout: timeout * 1000, maxBuffer: 1000000 });
        return { success: true, output: output.slice(0, 10000) };
      } catch (e) {
        return { success: false, output: e.stdout?.slice(0, 5000) || "", error: e.stderr?.slice(0, 5000) || e.message };
      }
    }
  }
];

const toolDefs = tools.map(t => ({
  type: "function",
  function: { name: t.name, description: t.description, parameters: t.parameters }
}));

// ─── LLAMAR AL MODELO ───────────────────────────────────────

async function llamarModelo(messages, opts = {}) {
  const body = {
    model: MODEL,
    messages,
    max_tokens: 4096,
    ...(opts.sinTools ? {} : { tools: toolDefs, tool_choice: "auto" })
  };

  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${DEEPSEEK_KEY}` },
    body: JSON.stringify(body)
  });

  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
  return res.json();
}

// ─── FASE DE PLAN ───────────────────────────────────────────

async function generarPlan(input) {
  console.log("\n📋 Generando plan...\n");

  const messages = [
    {
      role: "system",
      content: `Eres un arquitecto de software. Tu tarea es crear un PLAN detallado paso a paso para resolver la solicitud del usuario.

IMPORTANTE: NO ejecutes nada. Solo genera un plan claro con:
1. Resumen de lo que hay que hacer
2. Pasos concretos (cada paso: qué archivo tocar, qué comando ejecutar, qué esperar)
3. Dependencias entre pasos

Formatea el plan así:

## 📋 Plan
**Objetivo:** ...

### Paso 1: ...
**Acción:** ...
**Comando/Archivo:** ...
**Validación:** ...

### Paso 2: ...
...
`
    },
    { role: "user", content: input }
  ];

  const data = await llamarModelo(messages, { sinTools: true });
  const plan = data.choices[0].message.content;

  console.log(plan);
  return plan;
}

// ─── FASE DE EJECUCIÓN ──────────────────────────────────────

async function ejecutar(input, plan) {
  const messages = [
    {
      role: "system",
      content: `Eres un asistente de código que ejecuta un plan paso a paso.

Tienes herramientas: read (leer archivos), write (escribir archivos), bash (ejecutar comandos).

Sigue el plan aprobado. Después de cada paso, confirma el resultado.
Si algo falla, intenta arreglarlo o avisa al usuario.

PLAN A EJECUTAR:
${plan}`
    },
    { role: "user", content: input }
  ];

  let turnos = 0;
  const MAX_TURNOS = 30;

  while (turnos < MAX_TURNOS) {
    turnos++;
    console.log(`\n── Turno ${turnos} ──`);

    const data = await llamarModelo(messages);
    const msg = data.choices[0].message;

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      console.log(`🤖 ${msg.content || ""}`);
      break;
    }

    console.log(`🤖 ${msg.content || ""}`);
    messages.push({ role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls });

    for (const tc of msg.tool_calls) {
      const toolName = tc.function.name;
      const args = JSON.parse(tc.function.arguments);
      const tool = tools.find(t => t.name === toolName);

      console.log(`🔧 ${toolName}(${JSON.stringify(args)})`);

      if (!tool) {
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify({ success: false, error: `Unknown tool: ${toolName}` }) });
        continue;
      }

      try {
        const result = await tool.execute(args);
        console.log(`   → ${result.success ? "✅ OK" : "❌ Error"}`);
        if (result.output) console.log(`   → ${result.output.slice(0, 300)}`);
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
      } catch (e) {
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify({ success: false, error: e.message }) });
      }
    }
  }

  console.log(`\n✔ Ejecución completa (${turnos} turnos)`);
}

// ─── MODO PLAN ──────────────────────────────────────────────

async function modoPlan(input) {
  // Fase 1: Generar plan
  const plan = await generarPlan(input);

  // Fase 2: Preguntar
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await new Promise(r => {
    rl.question("\n¿Ejecutar este plan? (s/N): ", r);
  });
  rl.close();

  if (respuesta.toLowerCase() !== "s" && respuesta.toLowerCase() !== "si" && respuesta.toLowerCase() !== "y" && respuesta.toLowerCase() !== "yes") {
    console.log("❌ Plan cancelado.");
    return;
  }

  // Fase 3: Ejecutar
  await ejecutar(input, plan);
}

// ─── MODO NORMAL ────────────────────────────────────────────

async function modoNormal(input) {
  const messages = [
    {
      role: "system",
      content: `Eres un asistente de código. Tienes herramientas para leer y escribir archivos, y ejecutar comandos en bash.
Usa las herramientas cuando sea necesario. Responde al usuario después de cada acción.`
    },
    { role: "user", content: input }
  ];

  let turnos = 0;
  const MAX_TURNOS = 20;

  while (turnos < MAX_TURNOS) {
    turnos++;
    console.log(`\n── Turno ${turnos} ──`);

    const data = await llamarModelo(messages);
    const msg = data.choices[0].message;

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      console.log(`🤖 ${msg.content || ""}`);
      break;
    }

    console.log(`🤖 ${msg.content || ""}`);
    messages.push({ role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls });

    for (const tc of msg.tool_calls) {
      const toolName = tc.function.name;
      const args = JSON.parse(tc.function.arguments);
      const tool = tools.find(t => t.name === toolName);

      console.log(`🔧 ${toolName}(${JSON.stringify(args)})`);

      if (!tool) {
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify({ success: false, error: `Unknown: ${toolName}` }) });
        continue;
      }

      try {
        const result = await tool.execute(args);
        console.log(`   → ${result.success ? "✅ OK" : "❌ Error"}`);
        if (result.output) console.log(`   → ${result.output.slice(0, 300)}`);
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
      } catch (e) {
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify({ success: false, error: e.message }) });
      }
    }
  }

  console.log(`\n✔ Hecho en ${turnos} turno(s)`);
}

// ─── MAIN ───────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const esPlan = args.includes("--plan");

  if (esPlan) {
    const input = args.filter(a => a !== "--plan").join(" ");
    if (!input) {
      console.log("Uso: mini-pi --plan 'describe tu tarea'");
      process.exit(1);
    }
    await modoPlan(input);
  } else if (args.length > 0) {
    await modoNormal(args.join(" "));
  } else {
    // Modo interactivo con Tab para cambiar modo
    let modo = "normal"; // "normal" | "plan"

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      completer: (line) => {
        // Tab cambia el modo, no completa
        modo = modo === "normal" ? "plan" : "normal";
        // Re-dibujar el prompt
        rl.setPrompt(`[${modo === "normal" ? "⚡" : "📋"}] ${modo.toUpperCase()} > `);
        rl.prompt(true);
        return [[""], line];
      }
    });

    console.log("🧠 mini-pi — escribe 'salir' para terminar");
    console.log("   [TAB] cambia entre modo normal ⚡ y plan 📋\n");

    rl.setPrompt(`[⚡] NORMAL > `);
    rl.prompt();

    rl.on("line", async (input) => {
      if (input.toLowerCase() === "salir" || input.toLowerCase() === "exit") {
        rl.close();
        return;
      }
      try {
        if (modo === "plan" || input.startsWith("/plan ")) {
          const msg = input.startsWith("/plan ") ? input.slice(6) : input;
          await modoPlan(msg);
        } else {
          await modoNormal(input);
        }
      } catch (e) {
        console.error("Error:", e.message);
      }
      rl.setPrompt(`[${modo === "normal" ? "⚡" : "📋"}] ${modo.toUpperCase()} > `);
      rl.prompt();
    });

    rl.on("close", () => process.exit(0));
  }
}

main().catch(console.error);
