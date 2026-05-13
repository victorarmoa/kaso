# 📄 Cambio de Estrategia de Extracción de Datos PDF

## 🎯 Objetivo

Estamos procesando PDFs judiciales (modelo fijo: Cédula de Notificación)
y la estrategia actual basada en extracción lineal está generando datos
desordenados.

Debemos cambiar a una estrategia determinística y estructural.

------------------------------------------------------------------------

## 🚨 Problema Actual

-   El PDF no almacena texto en orden lógico.
-   La extracción lineal devuelve datos mezclados.
-   No se respeta la estructura jurídica del documento.

------------------------------------------------------------------------

## ✅ Nueva Estrategia Obligatoria

En lugar de depender del orden visual del texto:

1.  Extraer texto limpio usando `pdfjs-dist`.
2.  Reconstruir líneas ordenando por coordenadas (Y descendente, luego X
    ascendente).
3.  Normalizar texto:
    -   Eliminar saltos de línea innecesarios.
    -   Unir palabras cortadas por guión.
    -   Limpiar headers repetidos.
4.  Detectar bloques mediante patrones fijos (regex estructurales).
5.  Construir JSON estructurado y tipado.
6.  La configuración de qué datos extraer NO debe ir en el worker, ni en BullMQ, ni en el extractor.
Debe ir en:
     CedulaParser (capa de dominio): Porque: El worker solo ejecuta Jobs, pdfjs-dist solo extrae texto, rebuildLines solo ordena y el parser es quien entiende el modelo judicial.

------------------------------------------------------------------------

## 🏗 Arquitectura Definida

BullMQ (concurrency 1)\
↓\
Worker\
↓\
pdfjs-dist\
↓\
Rebuild lines (orden por coordenadas)\
↓\
CedulaParser (parser estructural por patrones)\
↓\
Persistencia en DB

------------------------------------------------------------------------

## 🔒 Reglas Técnicas

-   El formato del PDF es SIEMPRE el mismo.
-   No usar parsers simples tipo `pdf-parse`.
-   No confiar en el orden por defecto del texto extraído.
-   El parser debe ser específico para este modelo judicial.
-   Validar existencia de campos críticos (expediente, carátula, fecha).
-   Si el formato no coincide, lanzar error controlado.

------------------------------------------------------------------------

## 🧠 Resultado Esperado

Ejemplo de JSON final:

``` json
{
 "fechaCedula": "",
 "sr/a ":"", 
 "tribunal": "",
 "expediente": "",
  "caratula": "",
  }
```

------------------------------------------------------------------------

## ⚙️ Contexto Operativo

-   Node.js + TypeScript
-   BullMQ con `concurrency: 1`
-   Máximo 20 PDFs por día
-   Máximo 4 páginas por PDF
-   Prioridad: estabilidad y determinismo

------------------------------------------------------------------------

## 🎯 Meta Final

Garantizar una extracción robusta, predecible y resistente al desorden
visual interno del PDF.
