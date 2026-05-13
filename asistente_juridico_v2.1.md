# 📄 Asistente Jurídico Estratégico — Especificación v2.0

> **Versión:** 2.1  
> **Fecha:** 2026-05-04  
> **Basado en:** análisis de corpus real de 5 cédulas de notificación del Poder Judicial de la Nación (Córdoba)  
> **Destinatario:** agente de desarrollo  
> **Cambios v2.1:** Fix crítico en CedulaParser — regex de expediente roto para números cortos (ej: "30/2016")

---

## 🎯 Objetivo del sistema

Procesar PDFs de Cédulas de Notificación del Poder Judicial de la Nación Argentina,
extraer datos estructurados, clasificar la resolución judicial embebida e invocar
un LLM para producir un análisis estratégico accionable para el abogado.

---

## 🏗 Arquitectura completa

```
BullMQ (concurrency: 1)
  ↓
Worker
  ↓
pdfjs-dist → extracción de texto por página
  ↓
RebuildLines → reconstrucción de líneas por coordenadas
  ↓
ExtractorDeBloque
  ├── PaginasCedula   → CedulaParser   → metadata estructurada
  ├── PaginasBlanco   → ignorar
  ├── PaginasResolucion → ResolucionEngine
  └── PaginasEscritos → ignorar (no son resoluciones judiciales)
          ↓
     ResolucionEngine
          ↓
     Clasificación determinística (tipo + subtipo + condición LLM)
          ↓ (solo si debeInvocarLLM() = true)
     LLMAnalyzer
          ↓
     JSON estratégico validado
  ↓
Persistencia en DB
```

---

## 🧩 Módulo 1 — ExtractorDeBloque

### Responsabilidad

Separar el contenido del PDF en bloques tipificados. Cada bloque tiene un tipo
y un rango de páginas. Opera exclusivamente sobre el array de páginas devuelto
por `pdfjs-dist`.

### Tipos de bloque

```typescript
type TipoBloque =
  | "CEDULA"       // página de la cédula de notificación
  | "BLANCO"       // página vacía o casi vacía
  | "RESOLUCION"   // resolución judicial (decreto o auto)
  | "ESCRITO"      // presentación de parte (no es resolución)
  | "COMPROBANTE"  // imagen/comprobante bancario u otro adjunto
```

### Señales de detección por tipo

**CEDULA** — cualquiera de estas cadenas presentes:
```
"Cédula de Notificación"
"Queda Ud. legalmente notificado"
"Sistema Gestión Notificaciones Electrónicas"
"Poder Judicial de la Nación" + "Fecha de emisión"
```

**BLANCO** — texto extraído con menos de 20 caracteres (ignorar).

**ESCRITO** — cualquiera de estas cadenas presentes:
```
"Sr. Juez Federal:"
"Sr. Juez:"
"respetuosamente comparezco y digo"
"POR SER DE LEY"
"Proveyendo al escrito"  ← OJO: esto puede estar en el decreto también,
                            verificar si la firma es del juez o del letrado
```

> ⚠️ **Regla de precedencia:** si una página contiene tanto señales de ESCRITO
> como firma de juez/secretario, clasificar como RESOLUCION.

**COMPROBANTE** — página sin texto estructurado o con texto mínimo + imagen dominante.

**RESOLUCION** — todo lo que no sea ninguno de los anteriores. Señales de confirmación:
```
"Poder Judicial de la Nación" + nombre del tribunal (sin "Cédula de Notificación")
"Córdoba, [fecha].-"
"Córdoba, fecha de firma electrónica"
hash de identificación al inicio: "#NNNNN#NNNNN#NNNNN..."
firma de juez o secretario al final
```

### Salida esperada

```typescript
interface BloqueDocumento {
  cedula: Pagina[];
  resolucion: Pagina[] | null;
  escritos: Pagina[];          // para ignorar, pero loggear que existen
  comprobantes: Pagina[];      // para ignorar
}
```

---

## 🧩 Módulo 2 — CedulaParser

### Responsabilidad

Extraer metadata estructurada de las páginas de tipo CEDULA.

### Campos a extraer

```typescript
interface MetadataCedula {
  numeroCedula: string;           // "26000103039143"
  fechaEmision: string;           // ISO: "2026-02-10"
  destinatario: string;           // "ANGEL SEBASTIAN YOCCA"
  domicilio: string;              // CUIL/CUIT: "20238462712"
  tipoDomicilio: "ELECTRONICO" | "CONSTITUIDO" | "REAL";
  tribunal: string;               // "JUZGADO FEDERAL DE CORDOBA 3"
  secretaria: string | null;      // "SECRETARÍA LABORAL Y PREVISIONAL"
  expediente: string;             // "30/2016" — siempre normalizado sin espacios
  caratula: string;               // "HEREDIA..."
  firmante: string;               // "REGINA URIBURU, SECRETARIA DE JUZGADO"
  textoCedula: string | null;     // texto transcripto en la cédula (si hay)
}
```

---

### 🐛 Fix crítico — Extracción de expediente (bug detectado en corpus)

**Problema:** el campo `expediente` arrojaba "Campos críticos faltantes: expediente"
para el caso corpus 001 (HEREDIA, expediente `30/2016`).

**Causa raíz:** el regex original usaba `\d{4,}` que exige mínimo 4 dígitos antes
del slash. El expediente `30 / 2016` tiene solo 2 dígitos (`30`) y además tiene
espacios alrededor del slash, por lo que no matcheaba.

**Comparación de los dos documentos del corpus:**

| Documento | Texto en PDF | Resultado anterior | Resultado esperado |
|-----------|-------------|-------------------|-------------------|
| PEDROZO (002) | `Expte Nro. 9865 / 2020` | ✅ `9865/2020` | `9865/2020` |
| HEREDIA (001) | `Expte Nro. 30 / 2016` | ❌ campo faltante | `30/2016` |

**Variantes observadas en el corpus real:**

```
"Expte Nro. 30 / 2016"          ← número corto, espacios alrededor del slash
"Expte Nro. 9865 / 2020"        ← número largo, espacios alrededor del slash
"Expte Nro. 43869/2016"         ← sin espacios
"Expte. N° FCB 9865/2020/CA2"   ← formato Cámara con prefijo FCB y sufijo /CA2
"33755/2015"                    ← solo en resolución, sin prefijo "Expte"
"31060014/2011"                 ← número muy largo (expediente civil antiguo)
```

**Fix — nuevo regex y función de normalización:**

```typescript
// services/parser/cedulaParser.service.ts

/**
 * Extrae y normaliza el número de expediente.
 *
 * Maneja todas las variantes observadas en el corpus:
 * - Números cortos: "30 / 2016"
 * - Números largos: "31060014/2011"
 * - Con espacios alrededor del slash: "9865 / 2020"
 * - Con prefijo de fuero: "FCB 9865/2020/CA2" → "9865/2020"
 * - Sin espacios: "43869/2016"
 */
function extraerExpediente(texto: string): string | null {
  // Regex principal: captura cualquier cantidad de dígitos, espacios opcionales,
  // slash, espacios opcionales, 4 dígitos de año
  // El \b al inicio evita matchear dentro de números más largos accidentalmente
  const regexPrincipal = /Expte\.?\s*(?:Nro\.?|N[°º]?)?\s*(?:[A-Z]+\s+)?(\d+)\s*\/\s*(\d{4})/i;

  const match = texto.match(regexPrincipal);
  if (match) {
    // Normalizar: eliminar espacios, formato "NUMERO/AÑO"
    return `${match[1]}/${match[2]}`;
  }

  // Fallback: buscar en la resolución (páginas siguientes ya procesadas)
  // formato simple NNN/AAAA sin prefijo
  const regexSimple = /\b(\d+)\s*\/\s*(20\d{2}|19\d{2})\b/;
  const matchSimple = texto.match(regexSimple);
  if (matchSimple) {
    return `${matchSimple[1]}/${matchSimple[2]}`;
  }

  return null;
}

/**
 * Validación de campos críticos con log diferenciado.
 * "expediente" es crítico pero recuperable desde la resolución.
 */
function validarCamposCriticos(cedula: Partial<MetadataCedula>): void {
  const criticos = ["numeroCedula", "fechaEmision", "expediente", "tribunal"];
  const faltantes = criticos.filter(
    (campo) => !cedula[campo as keyof MetadataCedula]
  );

  if (faltantes.length > 0) {
    // No lanzar excepción — marcar para revisión manual y continuar
    logger.warn("Campos críticos no extraídos de la cédula", {
      faltantes,
      numeroCedula: cedula.numeroCedula ?? "DESCONOCIDO",
      accion: "intentar recuperar desde páginas de resolución",
    });

    // Si falta expediente específicamente, intentar recuperarlo
    // desde el texto de la resolución (lo hace el caller)
    if (faltantes.includes("expediente")) {
      cedula.requiereRecuperacionExpediente = true;
    }

    // Solo marcar revisión manual si faltan campos no recuperables
    const noRecuperables = faltantes.filter((f) => f !== "expediente");
    if (noRecuperables.length > 0) {
      cedula.requiereRevisionManual = true;
    }
  }
}

/**
 * Intenta recuperar el expediente desde el texto de la resolución
 * cuando no pudo extraerse de la cédula.
 */
function recuperarExpedienteDesdeResolucion(
  textoResolucion: string
): string | null {
  // En la resolución suele aparecer en el encabezado sin prefijo "Expte"
  // Ej: "30/2016" en línea separada, o "43869/2016"
  const lineas = textoResolucion.split("\n");
  for (const linea of lineas.slice(0, 10)) { // buscar solo en las primeras 10 líneas
    const match = linea.trim().match(/^(\d+)\s*\/\s*(20\d{2}|19\d{2})$/);
    if (match) {
      return `${match[1]}/${match[2]}`;
    }
  }
  return null;
}
```

**Integración en el worker:**

```typescript
// Si el parser no pudo extraer el expediente de la cédula,
// intentar recuperarlo desde el encabezado de la resolución
if (cedula.requiereRecuperacionExpediente && bloques.resolucion) {
  const textoResolucion = unirTexto(bloques.resolucion);
  cedula.expediente = recuperarExpedienteDesdeResolucion(textoResolucion);

  if (cedula.expediente) {
    logger.info("Expediente recuperado desde resolución", {
      expediente: cedula.expediente,
      numeroCedula: cedula.numeroCedula,
    });
  } else {
    logger.error("No se pudo recuperar expediente", {
      numeroCedula: cedula.numeroCedula,
    });
    cedula.requiereRevisionManual = true;
  }
}
```

---

### Casos edge del CedulaParser documentados

| Caso | Descripción | Comportamiento correcto |
|------|-------------|------------------------|
| Expediente corto | `30 / 2016` — 2 dígitos + espacios | Normalizar a `30/2016` |
| Expediente con fuero | `FCB 9865/2020/CA2` | Extraer `9865/2020`, ignorar prefijo y sufijo |
| Expediente civil largo | `31060014/2011` | Extraer normalmente |
| Expediente solo en resolución | No aparece en cédula | Recuperar desde encabezado de resolución |
| Cédula sin texto resolución | `"Queda Ud. legalmente notificado"` directo | `textoCedula = null` |
| Cédula con texto parcial | Montos transcriptos en pág 1 (corpus 003) | Guardar en `textoCedula`, NO usar como bloque LLM |

---

> **Nota general:** algunas cédulas transcriben parcialmente el texto de la resolución
> en la página 1 (caso corpus 003 - AVILA). Ese texto debe extraerse en
> `textoCedula` pero NO debe usarse como `bloqueResolucion` para el LLM.
> El bloque para el LLM siempre viene de las páginas de tipo RESOLUCION.

---

## 🧩 Módulo 3 — ResolucionEngine

### Responsabilidad

Clasificar determinísticamente la resolución y decidir si invocar el LLM.
NO interpreta — solo clasifica.

### Tipos y subtipos

```typescript
type TipoResolucion = "DECRETO" | "AUTO"

type SubtipoResolucion =
  | "PROVIDENCIA_SIMPLE"      // mero trámite, sin plazo
  | "DECRETO_CON_TRASLADO"    // corre traslado a una parte
  | "AUTO_INTERLOCUTORIO"     // resuelve incidente dentro del proceso
  | "SENTENCIA_CAMARA"        // fallo de segunda instancia
  | "AUTO_REGULATORIO"        // regula honorarios

type TipoTribunal = "JUZGADO" | "CAMARA" | "CSJN"
type Instancia    = "PRIMERA" | "SEGUNDA" | "EXTRAORDINARIA"
```

### Clasificación determinística

```typescript
interface ClasificacionResolucion {
  tipo: TipoResolucion;
  subtipo: SubtipoResolucion;
  tipoTribunal: TipoTribunal;
  instancia: Instancia;
  textoNormalizado: string;    // texto limpio para el LLM
  cantidadPalabras: number;
}

function clasificar(paginas: Pagina[]): ClasificacionResolucion {
  const texto = unirTexto(paginas);

  const tipoTribunal = detectarTribunal(texto);
  // "CAMARA FEDERAL" → CAMARA
  // "JUZGADO FEDERAL" → JUZGADO
  // "CORTE SUPREMA" → CSJN

  const instancia = tipoTribunal === "CAMARA" ? "SEGUNDA" : "PRIMERA";

  const tipo = detectarTipo(texto);
  // Señales de AUTO:
  //   - texto > 200 palabras
  //   - "Vistos los autos", "Considerando:", "SE RESUELVE:"
  //   - firma de JUEZ (no de SECRETARIO)
  //   - múltiples puntos resolutivos (I.-, II.-, III.-)
  // Señales de DECRETO:
  //   - texto < 200 palabras
  //   - firma de SECRETARIO
  //   - "Por recibido", "Agréguese", "Proveyendo al escrito"

  const subtipo = detectarSubtipo(texto, tipo);

  return {
    tipo,
    subtipo,
    tipoTribunal,
    instancia,
    textoNormalizado: texto.trim(),
    cantidadPalabras: texto.split(/\s+/).length,
  };
}
```

### Regla de invocación del LLM

**ACTUALIZADA respecto a v1** — los DECRETOs con acción también invocan LLM:

```typescript
function debeInvocarLLM(c: ClasificacionResolucion): boolean {
  // Siempre invocar para AUTOs
  if (c.tipo === "AUTO") return true;

  // No invocar para decretos de mero trámite sin plazo
  if (c.subtipo === "PROVIDENCIA_SIMPLE" && c.cantidadPalabras < 50) {
    return false;
  }

  // Invocar para DECRETOs que implican plazo o acción sobre el abogado
  const patronesDeAccion = [
    /traslado/i,
    /intím/i,
    /\d+\s*días/i,
    /transfier/i,
    /embargo/i,
    /apercibimiento/i,
    /requiérase/i,
    /córrase/i,
  ];

  return patronesDeAccion.some((p) => p.test(c.textoNormalizado));
}
```

---

## 🧩 Módulo 4 — LLMAnalyzer

### Responsabilidad

Invocar la API de Anthropic con el texto de la resolución y devolver
un JSON estratégico validado. Es el único módulo que usa IA generativa.

### Modelo recomendado

```
claude-opus-4-5
```

Justificación: los documentos jurídicos requieren razonamiento preciso sobre
plazos, riesgos procesales y recomendaciones. El costo adicional respecto a
Sonnet es justificable dado el volumen típico de un estudio jurídico y las
consecuencias reales de un error de clasificación de urgencia.

### Implementación

```typescript
// services/llm/llmAnalyzer.service.ts

import Anthropic from "@anthropic-ai/sdk";
import { PROMPT_ANALIZAR_RESOLUCION } from "./prompts/analizarResolucion.prompt";

const client = new Anthropic(); // ANTHROPIC_API_KEY desde env

export interface AnalisisLLM {
  tipoResolucion: "DECRETO" | "AUTO";
  resumen: string;
  implicaAccion: boolean;
  urgencia: "ALTA" | "MEDIA" | "BAJA";
  plazoDetectado: string | null;
  riesgoProcesal: "ALTO" | "MEDIO" | "BAJO";
  recomendacion: string;
  requiereRevisionManual?: boolean;
}

export async function analizarResolucion(
  bloqueResolucion: string
): Promise<AnalisisLLM> {
  const prompt = PROMPT_ANALIZAR_RESOLUCION.replace(
    "${bloqueResolucion}",
    bloqueResolucion
  );

  const message = await client.messages.create({
    model: "claude-opus-4-5",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
  });

  const texto =
    message.content[0].type === "text" ? message.content[0].text : "";

  return parsearRespuesta(texto, bloqueResolucion);
}

function parsearRespuesta(texto: string, bloqueOriginal: string): AnalisisLLM {
  try {
    const limpio = texto.replace(/```json|```/g, "").trim();
    const resultado = JSON.parse(limpio);
    // validar campos obligatorios
    const camposRequeridos = [
      "tipoResolucion", "resumen", "implicaAccion",
      "urgencia", "plazoDetectado", "riesgoProcesal", "recomendacion"
    ];
    for (const campo of camposRequeridos) {
      if (!(campo in resultado)) throw new Error(`Campo faltante: ${campo}`);
    }
    return resultado;
  } catch (err) {
    // escalar a revisión manual, NUNCA inventar datos
    logger.error("LLM parse error", { error: err, texto, bloqueOriginal });
    return {
      tipoResolucion: "DECRETO",
      resumen: "Error al procesar la respuesta del LLM. Revisión manual requerida.",
      implicaAccion: false,
      urgencia: "BAJA",
      plazoDetectado: null,
      riesgoProcesal: "BAJO",
      recomendacion: "Revisar manualmente este documento.",
      requiereRevisionManual: true,
    };
  }
}
```

---

## 📝 Prompt del sistema — v2.0

Este es el prompt versionado que debe mantenerse como constante en el código.
No debe generarse dinámicamente ni modificarse en runtime.

```typescript
// services/llm/prompts/analizarResolucion.prompt.ts

export const PROMPT_ANALIZAR_RESOLUCION = `
Actuá como un asistente jurídico especializado en derecho procesal argentino,
con conocimiento específico del fuero federal de Córdoba.

Vas a recibir el texto de una resolución judicial extraída de una Cédula de
Notificación del Poder Judicial de la Nación. El texto puede corresponder a
un DECRETO (providencia de trámite, firmada generalmente por el secretario)
o a un AUTO (resolución de fondo o interlocutoria, firmada por el juez).

Puede tratarse también de una resolución de Cámara (segunda instancia), que
tiene estructura de acuerdo de sala con votos individuales de los jueces.

Analizá el contenido con criterio jurídico estricto y devolvé EXCLUSIVAMENTE
un objeto JSON con los siguientes campos, sin ningún texto adicional antes
ni después del JSON:

{
  "tipoResolucion": "DECRETO" | "AUTO",
  "resumen": "explicación clara y concisa en español de qué resolvió el tribunal",
  "implicaAccion": true | false,
  "urgencia": "ALTA" | "MEDIA" | "BAJA",
  "plazoDetectado": "descripción del plazo" | null,
  "riesgoProcesal": "ALTO" | "MEDIO" | "BAJO",
  "recomendacion": "acción concreta y específica que debe tomar el abogado"
}

Reglas de clasificación:

URGENCIA:
- ALTA: hay un plazo explícito corriendo, hay intimación con apercibimiento,
  hay orden de transferencia o embargo, hay traslado que venció o está por vencer
- MEDIA: hay una resolución que modifica el estado del proceso (regulación de
  honorarios, sentencia de Cámara, auto interlocutorio sin plazo inmediato)
- BAJA: providencia de mero trámite sin plazo (agregar informe, tomar nota,
  incorporar documentación)

PLAZO:
- Si hay plazo explícito en días/horas: indicarlo literalmente ("15 días", "5 días hábiles")
- Si hay traslado sin plazo explícito: asumir "5 días hábiles (art. 150 CPCCN)"
- Si no hay plazo: null

RIESGO PROCESAL:
- ALTO: vencimiento de plazo puede causar pérdida de derecho, ejecución,
  embargo o resolución adversa sin posibilidad de recurso
- MEDIO: hay impacto económico o procesal relevante pero con margen de maniobra
- BAJO: sin consecuencias procesales inmediatas

RECOMENDACION:
- Debe ser una acción concreta (no genérica)
- Mencionar el plazo si lo hay
- Si hay múltiples acciones requeridas, numerarlas
- Si la resolución es de Cámara y confirma algo desfavorable, evaluar
  posibilidad de Recurso Extraordinario Federal

Reglas de integridad:
- No inventar información que no esté en el texto
- No inferir datos de resoluciones anteriores mencionadas
- Si hay ambigüedad real, indicarla en el resumen
- Si el texto es insuficiente para analizar, usar recomendacion:
  "Texto insuficiente para análisis. Revisar documento original."
  y marcar implicaAccion: false

Texto de la resolución:
"""
\${bloqueResolucion}
"""
`.trim();
```

---

## 📋 Formato de salida completo del sistema

Por cada documento procesado, la DB debe almacenar:

```typescript
interface ResultadoProcesamiento {
  // de la cédula
  numeroCedula: string;
  fechaEmision: string;
  expediente: string;
  caratula: string;
  tribunal: string;
  secretaria: string | null;
  destinatario: string;

  // de la clasificación determinística
  tipoResolucion: "DECRETO" | "AUTO" | null;
  subtipo: string | null;
  tipoTribunal: "JUZGADO" | "CAMARA" | "CSJN" | null;
  instancia: "PRIMERA" | "SEGUNDA" | "EXTRAORDINARIA" | null;
  tieneResolucionEmbebida: boolean;
  tieneEscritos: boolean;           // para auditoría

  // del LLM (null si no se invocó)
  resumen: string | null;
  implicaAccion: boolean | null;
  urgencia: "ALTA" | "MEDIA" | "BAJA" | null;
  plazoDetectado: string | null;
  riesgoProcesal: "ALTO" | "MEDIO" | "BAJO" | null;
  recomendacion: string | null;

  // control de calidad
  llmInvocado: boolean;
  requiereRevisionManual: boolean;
  errorProcesamiento: string | null;

  // auditoría
  creadoEn: Date;
  tiempoProcesamiento: number;      // ms
}
```

---

## 🛡 Validaciones obligatorias

```typescript
// Antes de persistir
function validarResultado(r: ResultadoProcesamiento): void {
  if (r.llmInvocado && !r.resumen) {
    r.requiereRevisionManual = true;
    logger.warn("LLM invocado pero sin resumen", { expediente: r.expediente });
  }

  if (r.urgencia === "ALTA" && !r.plazoDetectado) {
    logger.warn("Urgencia ALTA sin plazo detectado", { expediente: r.expediente });
  }

  if (r.riesgoProcesal === "ALTO") {
    logger.error("RIESGO ALTO detectado", { expediente: r.expediente, resumen: r.resumen });
    // disparar notificación al abogado si el sistema lo soporta
  }
}
```

---

## 📁 Estructura de archivos

```
/services
  /llm
    llmAnalyzer.service.ts
    /prompts
      analizarResolucion.prompt.ts    ← versionar aquí, nunca inline
  /extractor
    extractorDeBloque.service.ts
    rebuilLines.service.ts
  /parser
    cedulaParser.service.ts
  /resolucion
    resolucionEngine.service.ts

/workers
  cedula.worker.ts

/types
  cedula.types.ts
  resolucion.types.ts
  llm.types.ts
```

---

## ⚙️ Integración en el worker

```typescript
// workers/cedula.worker.ts

async function procesarCedula(job: Job): Promise<ResultadoProcesamiento> {
  const inicio = Date.now();

  // 1. extraer texto por página
  const paginas = await extraerPaginas(job.data.rutaPDF);

  // 2. separar bloques
  const bloques = ExtractorDeBloque.separar(paginas);

  // 3. parsear cédula
  const cedula = CedulaParser.parsear(bloques.cedula);

  // 4. clasificar resolución
  let clasificacion = null;
  if (bloques.resolucion && bloques.resolucion.length > 0) {
    clasificacion = ResolucionEngine.clasificar(bloques.resolucion);
  }

  // 5. invocar LLM solo si corresponde
  let analisis: AnalisisLLM | null = null;
  let llmInvocado = false;

  if (clasificacion && debeInvocarLLM(clasificacion)) {
    llmInvocado = true;
    analisis = await analizarResolucion(clasificacion.textoNormalizado);
  }

  // 6. construir resultado
  const resultado: ResultadoProcesamiento = {
    ...cedula,
    tipoResolucion: clasificacion?.tipo ?? null,
    subtipo: clasificacion?.subtipo ?? null,
    tipoTribunal: clasificacion?.tipoTribunal ?? null,
    instancia: clasificacion?.instancia ?? null,
    tieneResolucionEmbebida: bloques.resolucion !== null,
    tieneEscritos: bloques.escritos.length > 0,
    ...analisis,
    llmInvocado,
    requiereRevisionManual: analisis?.requiereRevisionManual ?? false,
    errorProcesamiento: null,
    creadoEn: new Date(),
    tiempoProcesamiento: Date.now() - inicio,
  };

  // 7. validar y persistir
  validarResultado(resultado);
  await db.cedulas.create(resultado);

  return resultado;
}
```

---

## 🧪 Corpus de validación

El sistema debe validarse contra el corpus anotado disponible en `corpus.json`.
Los casos de prueba cubren los siguientes escenarios:

| ID | Tipo | Subtipo | Urgencia | LLM | Notas |
|----|------|---------|----------|-----|-------|
| 001 | DECRETO | PROVIDENCIA_SIMPLE | BAJA | No | Texto < 50 palabras, sin plazo |
| 002 | AUTO | SENTENCIA_CAMARA | MEDIA | Sí | Cámara, 3 jueces, 7 páginas |
| 003 | AUTO | AUTO_INTERLOCUTORIO | MEDIA | Sí | Aclaratoria honorarios, 2 organismos |
| 004 | DECRETO | DECRETO_CON_TRASLADO | ALTA | Sí | Plazo 15 días, escritos en págs 3-7 |
| 005 | DECRETO | DECRETO_CON_TRASLADO | ALTA | Sí | Plazo 5 días, escritos en págs 3-4 |

### Script de validación

```typescript
// scripts/validarCorpus.ts
import corpus from "../corpus.json";

for (const caso of corpus) {
  const resultado = await procesarCedula({ data: { rutaPDF: `corpus/pdfs/${caso.archivo}` } });

  const checks = {
    tipoResolucion: resultado.tipoResolucion === caso.resolucion.tipoResolucion,
    urgencia: resultado.urgencia === caso.resolucion.urgencia,
    implicaAccion: resultado.implicaAccion === caso.resolucion.implicaAccion,
    riesgoProcesal: resultado.riesgoProcesal === caso.resolucion.riesgoProcesal,
    llmInvocado: resultado.llmInvocado === (caso.resolucion.urgencia !== "BAJA" || caso.resolucion.tipoResolucion === "AUTO"),
  };

  const ok = Object.values(checks).filter(Boolean).length;
  const total = Object.keys(checks).length;

  console.log(`[${caso.id}] ${ok}/${total} ✓  ${ok < total ? "← REVISAR" : ""}`);
  if (ok < total) {
    console.log("  Diferencias:", Object.entries(checks).filter(([, v]) => !v).map(([k]) => k));
  }
}
```

---

## ⚠️ Reglas críticas de diseño (no negociables)

1. **El LLM nunca extrae texto** — eso lo hace pdfjs-dist + RebuildLines
2. **El LLM nunca clasifica el tipo básico** — eso lo hace ResolucionEngine
3. **Si el LLM falla, escalar a revisión manual** — nunca inventar datos
4. **Los prompts son constantes versionadas** — nunca generados dinámicamente
5. **Los escritos de partes NO son resoluciones** — ignorarlos, loggear su existencia
6. **Las páginas en blanco son esperables** — no interpretarlas como "sin resolución"
7. **Un DECRETO puede ser urgente** — la condición de invocación del LLM no es solo por tipo
8. **El plazo por defecto de traslado sin mención explícita es 5 días hábiles** (art. 150 CPCCN)

---

## 🔄 Cambios respecto a v1

| Aspecto | v1 | v2.0 | v2.1 |
|---------|----|----|------|
| Condición LLM | Solo `tipo == AUTO` | `tipo == AUTO` OR decreto con patrones de acción | Sin cambios |
| Separación de bloques | Por líneas | Por páginas + señales tipificadas | Sin cambios |
| Escritos de partes | No contemplado | Detectados y separados explícitamente | Sin cambios |
| Páginas en blanco | No contemplado | Detectadas y descartadas | Sin cambios |
| Subtipos | No existían | 5 subtipos definidos | Sin cambios |
| Plazo por defecto | No definido | 5 días hábiles (art. 150 CPCCN) | Sin cambios |
| Corpus de validación | No existía | 5 casos reales anotados | Bug anotado en caso 001 |
| Regex expediente | `\d{4,}\/\d{4}` — roto para números cortos | Sin cambios | **Fix:** `(\d+)\s*\/\s*(\d{4})` + normalización + recuperación desde resolución |
| Validación campos críticos | Lanza excepción | Lanza excepción | **Fix:** log + fallback + solo revisión manual si no recuperable |
