# Glosario e ideas transversales

[← Índice general](../README.md)

Compartido por todos los cursos. Cada curso nuevo **amplía** este archivo en lugar de crear su propio glosario. Indica de qué curso viene cada término nuevo si no es obvio.

## Ideas transversales

Lo que se repite en todas las lecciones (provienen de Platform 101; la 5 se amplió en Introducción a las evaluaciones).

1. **La API no tiene memoria.** Cada llamada reenvía el historial completo; los tokens de entrada crecen en cada vuelta.
2. **El pensamiento cuesta y ocupa `max_tokens`.** Los modelos actuales piensan por defecto: usa `max_tokens` alto (≈16 000).
3. **Siempre revisa `stop_reason`.** `end_turn` = terminó; `tool_use` = te toca ejecutar; `max_tokens` = cortado; `refusal` = rechazó; `pause_turn` = reenvía para continuar.
4. **Claude nunca ejecuta tus herramientas.** Solo pide; tu código (o el servidor de Anthropic, en las herramientas de servidor) ejecuta.
5. **El modelo más barato que cumpla es el correcto.** Mide con ejemplos reales antes de pagar por uno más grande. Primero filtra por precisión y después compara el costo por tarea completada.
6. **El historial es append-only.** Agrega, no edites el pasado: mantiene la caché y evita el 400 por pensamiento sellado.
7. **Escala el agente solo cuando haga falta.** Una llamada → bucle propio → Tool Runner → Managed Agents → multiagente. Cada nivel cuesta más y delega más.

## Glosario

| Término | Significado |
|---|---|
| `messages` | Lista de turnos `user` / `assistant` que forman la conversación |
| `system` | Instrucciones de rol/estilo para el modelo |
| `content` (respuesta) | Arreglo de bloques: `text`, `thinking`, `tool_use`, `server_tool_use`, resultados… |
| `stop_reason` | Por qué paró el modelo |
| `usage` | Tokens de entrada/salida consumidos (lo que se cobra) |
| `tool_use` / `tool_result` | Claude pide una herramienta / tú le devuelves el resultado |
| `tool_use_id` | Une cada resultado con su pedido |
| Tool Runner | Helper de la SDK que ejecuta el bucle de agente por ti |
| `effort` | Cuánto esfuerzo/pensamiento invierte el modelo (`low` → `max`) |
| Eval | Conjunto de ejemplos con respuesta esperada para medir calidad |
| Umbral (o piso) de precisión | Proporción mínima de casos que un modelo debe acertar; se fija según el costo de un error, antes de mirar precios (Intro a las evaluaciones) |
| Tarea completada | Caso que cumple todos los criterios (en la práctica de la lección 1, los tres campos correctos) (Intro a las evaluaciones) |
| Calificador (*grader*) | Código, modelo juez o persona que decide si una respuesta es correcta (Intro a las evaluaciones) |
| Caso | Una entrada con su respuesta esperada (Intro a las evaluaciones) |
| Conjunto etiquetado (*golden set*) | Casos con respuestas esperadas escritas por personas antes de ejecutar los modelos (Intro a las evaluaciones) |
| Juez LLM | Modelo que califica la respuesta de otro; sirve cuando hay varias formas correctas de decir lo mismo (Intro a las evaluaciones) |
| Rúbrica (*rubric*) | Reglas escritas y concretas sobre qué cuenta como correcto o incorrecto (Intro a las evaluaciones) |
| Veredicto | Decisión del juez: `correct`, `incorrect` o `unknown` (Intro a las evaluaciones) |
| `unknown` (veredicto) | Le permite al juez no adivinar; el caso queda pendiente de revisión humana (Intro a las evaluaciones) |
| Estratificar | Dar a cada tipo de caso una proporción parecida a la que tiene en producción (Intro a las evaluaciones) |
| Control (de un juez) | Respuesta con veredicto conocido, buena o mala, que sirve para comprobar el juez (Intro a las evaluaciones) |
| Calificación a ciegas | Calificar sin ver los veredictos del juez ni sus totales (Intro a las evaluaciones) |
| Respuesta no respaldada (alucinación) | Afirmación que el documento no respalda (Intro a las evaluaciones) |
| Citar antes de responder | Pedir primero la oración que respalda la respuesta y responder a partir de ella (Intro a las evaluaciones) |
| Pasada de verificación | Segunda solicitud que revisa la respuesta de la primera (Intro a las evaluaciones) |
| Conjunto de validación (*holdout*) | Casos que no se usaron para encontrar ni corregir fallos; solo sirven para comprobar la corrección (Intro a las evaluaciones) |
| Regresión | Respuesta correcta que pasa a ser incorrecta después de un cambio (Intro a las evaluaciones) |
| Variación entre ejecuciones | Diferencia de resultados al repetir los mismos casos con la misma configuración (Intro a las evaluaciones) |
| CI (integración continua) | Sistema que ejecuta pruebas automáticamente en cada cambio, por ejemplo GitHub Actions en cada PR (Intro a las evaluaciones) |
| Smoke eval | Eval pequeña y rápida (pocos casos) que se ejecuta en cada PR; detecta regresiones, no mide precisión (Intro a las evaluaciones) |
| Verificación obligatoria (*required check*) | Check que debe pasar para fusionar; se configura en la rama (ruleset), no en el workflow (Intro a las evaluaciones) |
| Batch API | Envía muchas solicitudes asíncronas a mitad de precio; resultados en cualquier orden, emparejados por `custom_id` (Intro a las evaluaciones) |
| `custom_id` | Etiqueta única de cada solicitud dentro de un batch (`^[a-zA-Z0-9_-]{1,64}$`) (Intro a las evaluaciones) |
| `request_counts` | Cuántas solicitudes de un batch terminaron bien, con error, canceladas o expiradas (Intro a las evaluaciones) |
| Drift | Caída lenta de la precisión porque las entradas reales cambian y dejan de parecerse a la suite (Intro a las evaluaciones) |
| Línea base móvil | Promedio de las noches recientes con el que se compara la puntuación de cada noche (Intro a las evaluaciones) |
| Costo de ejecución | Suma del costo de todas las llamadas de una eval, también las que fallan (Intro a las evaluaciones) |
| Costo por tarea completada | Costo de ejecución ÷ tareas completadas; no incluye el costo de corregir los errores (Intro a las evaluaciones) |
| Línea base (*baseline*) | Resultado de referencia con el que se compara un cambio (Intro a las evaluaciones) |
| Regla de 3/n | Con `n` casos y cero fallos, el error real podría llegar a cerca de 3/n (95% de confianza), si los casos son independientes y representativos (Intro a las evaluaciones) |
| Tokenizador | Divide el texto en tokens; cambia según el modelo. El de Claude 4.7 en adelante genera ~30% más tokens que el anterior (Intro a las evaluaciones) |
| Skill | Carpeta con `SKILL.md` (procedimiento, reglas, contexto) y scripts opcionales; se carga por niveles |
| `container` | Entorno de code execution donde corren las skills y el código |
| MCP | Protocolo para conectar Claude a servicios externos; el proveedor mantiene el servidor |
| `mcp_toolset` | Configura qué herramientas de un servidor MCP puede usar Claude (allowlist/denylist) |
| Ventana de contexto | Máximo de tokens (entrada + salida) por request; 1M en los modelos 5.x |
| Compactación | Resumen del historial en el servidor; llega como un bloque `compaction` |
| Caché de prompt | Reutiliza el prefijo a menor costo; no reduce el tamaño del contexto |
| Managed Agents | Anthropic corre el bucle del agente y el contenedor; tú creas agente, entorno y sesiones |
| Session | Una ejecución: agente + entorno + archivos + budget, en su propio contenedor |
| Outcome | Tarea con rúbrica; un evaluador independiente revisa hasta `satisfied` o `max_iterations` |
| Memory store | Archivos con versiones fuera del contenedor, montados en `/mnt/memory/` |
| Multiagente | Coordinador que delega en especialistas, cada uno con su propio contexto y los archivos compartidos |
| Skill `claude-api` | Skill integrada en Claude Code con documentación actualizada del SDK; se activa sola o con `/claude-api` |
| Definición de herramienta | `name` + `description` + `input_schema` (+ `input_examples` opcional). Es todo lo que Claude ve de una herramienta; nunca ve la función (Uso de herramientas) |
| `description` (herramienta) | Texto que decide **qué** herramienta elige Claude: qué hace, cuándo usarla y cuándo no, qué significa cada parámetro y qué no devuelve (Uso de herramientas) |
| `input_schema` | JSON Schema de los parámetros; la `description` de cada parámetro decide el **formato** de los valores; `required` marca los obligatorios (Uso de herramientas) |
| `input_examples` | Entradas de ejemplo en la definición; sin beta; ~100 tokens cada una en **cada** solicitud; la API rechaza los inválidos salvo por `pattern` (Uso de herramientas) |
| Herramientas superpuestas | Varias herramientas que hacen casi lo mismo; Claude tiene que adivinar. Se combinan en una sola con un parámetro (Uso de herramientas) |
| Eval saturada | Eval donde las variantes ya sacan el 100%: no puede mostrar cuál es mejor. Hacen falta casos más difíciles (Uso de herramientas) |
| `tool_choice` | `auto` (por defecto), `none`, `any` o `tool` (forzar). Forzar da 400 en Sonnet 5.5, Opus 5.5 y Fable 5.1+ (Uso de herramientas) |
| `strict: true` | En la definición de la herramienta: garantiza que `input` cumpla el esquema; exige `additionalProperties: false` (Uso de herramientas) |
| `between_tools` | `thinking: {type: "between_tools"}`: la forma de apagar el pensamiento en Sonnet 5.5, donde `disabled` da 400 (Uso de herramientas) |
| Respaldo ante rechazos (`fallbacks`) | Si el modelo rechaza la solicitud por seguridad, la API la reenvía a otro modelo en la misma llamada; se ve en `usage.iterations` (Uso de herramientas) |
| Prompt de sistema de herramientas | Tokens que la API agrega sola cuando hay `tools`: 286 en Sonnet/Opus 5.5, 354 en Sonnet 5 (Uso de herramientas) |
| Uso estricto de herramientas (`strict: true`) | Muestreo restringido por gramática: la entrada de la herramienta siempre cumple el esquema (salvo rechazo, `max_tokens` o mayúsculas en `enum`/`const`). Va en el nivel superior de la herramienta (Uso de herramientas) |
| Gramática | Reglas compiladas desde el JSON Schema que dicen qué tokens pueden venir en cada punto; se compila la primera vez y queda en caché 24 h (Uso de herramientas) |
| Muestreo restringido por gramática | Al generar, el modelo solo puede elegir tokens que la gramática permite (Uso de herramientas) |
| Validador | Código del backend que revisa cada llamada (Pydantic, Zod). Es la fuente de las reglas: el esquema se genera desde él (Uso de herramientas) |
| Esquema generado | JSON Schema que sale del validador (`z.toJSONSchema`, `model_json_schema`); evita que el esquema y el validador se desvíen (Uso de herramientas) |
| Campo anulable | Acepta un valor o `null` (`.nullable()`, `str \| None`); genera `anyOf`. Máximo 16 por solicitud con `strict` (Uso de herramientas) |
| Límites (*bounds*) | `minimum`, `maximum`, `minLength`, `maxLength`… No van en un esquema `strict`: van en el validador y en la descripción (Uso de herramientas) |
| Llamadas paralelas a herramientas | Varios bloques `tool_use` en una sola respuesta; están activadas por defecto (`disable_parallel_tool_use: true` las apaga) (Uso de herramientas) |
| `is_error` | Campo del `tool_result` que marca una herramienta fallida; el `content` dice qué pasó y qué intentar. El bucle sigue (Uso de herramientas) |
| `Promise.all` / `Promise.allSettled` | En TS, ejecutan promesas a la vez; `all` rechaza en cuanto una falla y se pierden las demás, `allSettled` espera a todas (Uso de herramientas) |
| Streaming (SSE) | La respuesta llega por partes como eventos (`content_block_start` → `content_block_delta` → `content_block_stop`); no acelera la respuesta, mejora lo que ve el usuario mientras espera (Uso de herramientas) |
| `input_json_delta` | Fragmento de la entrada de una herramienta (`partial_json`) durante el streaming; no es JSON válido hasta el final del bloque (Uso de herramientas) |
| `finalMessage()` | En un stream, devuelve el `Message` completo, igual al de `create`; en Python, `get_final_message()` (Uso de herramientas) |
| Línea de estado | La única línea que muestra la interfaz mientras el usuario espera; se actualiza con el nombre de la herramienta traducido (`STATUS`) (Uso de herramientas) |
| `eager_input_streaming` | Campo de la herramienta que manda su entrada sin que la API la guarde y valide primero; hay que validarla en el cliente (Uso de herramientas) |
| Ejecución de código | Herramienta de servidor (`code_execution_YYYYMMDD`): Claude escribe Python o bash, lo ejecuta en un contenedor de Anthropic y responde a partir de lo que imprime; sin controlador ni `tool_result` (Uso de herramientas) |
| Herramienta de servidor | Herramienta que corre en la infraestructura de Anthropic (ejecución de código, búsqueda web…): se declara en `tools` y su bucle ocurre dentro de una sola llamada (Uso de herramientas) |
| Files API | `client.files.upload/delete/list`: sube un archivo una vez y lo referencias por `file_id`; ya es GA, sin header beta; subir y borrar es gratis (Uso de herramientas) |
| `container_upload` | Bloque del mensaje del usuario `{type: "container_upload", file_id}` que copia un archivo de la Files API al contenedor (en `$INPUT_DIR`) (Uso de herramientas) |
| `pause_turn` | `stop_reason` cuando la API pausa un turno largo de herramientas de servidor: reenvía el contenido sin cambios, con el mismo `container`, y sin agregar "continúa" (Uso de herramientas) |
| Búsqueda web | Herramienta de servidor (`web_search_YYYYMMDD`, `name: web_search`): Claude busca mientras trabaja y responde con citas; $10 por cada 1 000 búsquedas, más los resultados como tokens de entrada (Uso de herramientas) |
| `allowed_domains` | Lista de dominios simples (`csagroup.org`, sin `https://` ni `*`) a la que se limitan los resultados de búsqueda; incluye subdominios y no se combina con `blocked_domains` (Uso de herramientas) |
| Filtrado dinámico | En `web_search_20260209`+, Claude ejecuta código que filtra los resultados antes de que entren al contexto: unas 4 veces menos tokens por búsqueda, pero en las pruebas no devolvió citas (Uso de herramientas) |
| `web_search_result_location` | Cita en `text.citations` con `url`, `title` y `cited_text`; esos campos no cuentan como tokens (Uso de herramientas) |
| `max_uses` | Límite de búsquedas por turno en la herramienta de búsqueda web; las fallidas cuentan para el límite, pero no se cobran (Uso de herramientas) |
| Computer use | Herramienta del cliente: Claude pide capturas, clics y texto, y tu programa los ejecuta en un escritorio; para software sin API, MCP ni CLI (Uso de herramientas) |
| `computer_toolset_20260801` | Versión actual (GA) de computer use: una entrada en `tools`, sin `name` ni tamaño de pantalla, con 17 miembros (`screenshot`, `left_click`, `type`, `wait`…) que se apagan con `configs` (Uso de herramientas) |
| Toolset (clase del SDK) | `BetaAbstractComputerToolset20260801`: la subclasificas, implementas solo los miembros que necesitas y el resto se envía deshabilitado; se pasa al Tool Runner en `tools` (Uso de herramientas) |
| `confirm` | Función que el toolset llama antes de cada acción; `true` la ejecuta. Ve la acción y su entrada, no la pantalla. Obligatoria si `type`, `key` o `hold_key` están activos (Uso de herramientas) |
| Backend (computer use) | Tu propio envoltorio sobre lo que controla el escritorio (VNC, xdotool…); en la práctica, `docker exec` con xdotool e ImageMagick (Uso de herramientas) |
| Browser use | `browser_toolset_20260801`: como computer use, pero lee y actúa sobre la página web directamente; mejor opción si la tarea no sale del navegador (Uso de herramientas) |
| Llamada programática a herramientas (PTC) | Claude escribe un script que llama a tus herramientas desde el contenedor de ejecución de código; los resultados van al script, no al contexto, y no se cobran como tokens (Uso de herramientas) |
| `allowed_callers` | Campo de una herramienta que dice quién puede llamarla: `direct` (Claude) o `code_execution_20260120` (el script). No es una frontera de seguridad (Uso de herramientas) |
| `caller` | Campo del bloque `tool_use` que indica de dónde vino la llamada: `{type: "direct"}` o `{type: "code_execution_20260120", tool_id}` (Uso de herramientas) |
| Punto de caché | Bloque con `cache_control`: se cachea todo el prefijo hasta ahí. En la última herramienta cubre toda la lista (Uso de herramientas) |
| Caché automática | `cache_control` a nivel de solicitud: la API pone el punto al final del último mensaje. Útil si la conversación crece; con preguntas sueltas solo escribe (Uso de herramientas) |
| `cache_read_input_tokens` / `cache_creation_input_tokens` | Tokens leídos de la caché (0.05× en Sonnet 5.5) y escritos en ella (1.25×, 2× con 1 h); `input_tokens` no los incluye (Uso de herramientas) |
