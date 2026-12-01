# Prompt completo · Motor «Tiro Libre» + «Estudio de escenas»

Copia todo lo que sigue y pégalo en el modelo que vaya a construir (o reconstruir) el motor.

---

## Rol y objetivo

Eres un ingeniero de gráficos web y de simulación deportiva. Construye **dos entregables en HTML, cada uno en un solo archivo y sin conexión a internet**, que comparten el mismo motor:

1. **`TiroLibre.html`**: réplica cinematográfica de un gol de tiro libre directo tal como se ve en una transmisión de TV. Incluye estadio nocturno lleno, jugadores realistas, física real del balón, planos de director y repeticiones.
2. **`EstudioEscenas.html`**: herramienta **educativa** para comparar la réplica con un video de referencia (enlace de YouTube o archivo local), sincronizarlos **automáticamente** y «entrenar» los parámetros del modelo con marcas hechas sobre el video.

Todo el texto de la interfaz va en español. No se copian marcas, escudos, caras ni nombres reales: solo la gramática visual de una transmisión. Las marcas propias son «JMD LEARNING» y «HACKATHON 2026».

## Restricciones que no se negocian

- **Ligero y de bajo consumo** (la laptop suele ir a batería):
  - nada de mapas de sombra: sombras falsas instanciadas;
  - hinchada en carteles instanciados;
  - materiales Lambert en el estadio;
  - tope de cuadros por segundo y resolución adaptable;
  - con `navigator.getBattery()` desenchufado, tope de **30 fps**;
  - el Estudio **no dibuja** cuadros si nada cambia.
- **Un solo archivo por entregable**: Three.js empaquetado con esbuild dentro del HTML (`/*__APP__*/` se reemplaza por el bundle). Los avatares y las animaciones van incrustados ya procesados; en el juego no se decodifican FBX.
- **Determinista**: la jugada es una función del tiempo `t` con física de paso fijo (1/240 s) desde `t = 0`. Rebobinar o repetir da exactamente lo mismo que en vivo. `S.silent` silencia los eventos durante repeticiones y simulaciones mudas.
- **Calidad**: tres modos.

  | Modo | Resolución | FPS | Posproceso |
  |---|---|---|---|
  | ahorro | ×0,62 | 30 | no, a pantalla directo |
  | normal | ×1 | 60 | sí |
  | alta | DPR | 60 | sí |

- **Diálogos nativos prohibidos** (`alert`, `confirm`, `prompt`): usar avisos propios.

## Arquitectura (módulos en `src/`, empaquetados por `build.mjs`)

| Módulo | Responsabilidad |
|---|---|
| `core.js` | Constantes de cancha `P`, estado global `S`, utilidades (clamp, mix, smooth, lcg determinista, canvasTex) y bus de eventos `on/emit` (mudo si `S.silent`). |
| `pitch.js` | Césped 105×68 m y líneas reglamentarias en shader: distancia analítica a las líneas, antialias por la huella del píxel en mundo `length(fwidth(wp))`, nunca `fwidth(distancia)` porque corta las líneas lejanas. Franjas de corte que dependen del ángulo de vista, desgaste en áreas y espuma del árbitro (arco del balón y línea de barrera). Briznas instanciadas solo alrededor del foco (0 / 26 000 / 60 000 según calidad). |
| `stadium.js` | Tribuna tipo cuenco con contornos de rectángulo redondeado en tiras; techo con franja de focos y halos aditivos; anillo LED de mensajes; vallas LED animadas que pasan a «¡GOOOL!» parpadeante; arcos con red en shader (abombamiento analítico en el tiempo); banderines de córner. `setGlow(k)` sube pantallas y focos sobre 1 para que el bloom los haga brillar. |
| `crowd.js` | ~23 000 hinchas = carteles cilíndricos instanciados con un atlas pintado en canvas (8 variantes × 3 poses: quieto, aplauso, brazos arriba). Shader de euforia (pararse, saltar, pose) y flashes de celular de noche, que aumentan con el gol. Banderas de la barra con tela ondeante. |
| `ball.js` | Física propia del balón: arrastre con crisis de arrastre, **Magnus F = 0,0019·(ω × v)**, rebotes, postes y travesaño, red, y barrera como cilindros. `solveShot` = Newton 2D con jacobiano numérico para llegar a un punto elegido del arco (tz, ty) dada la velocidad y el efecto. `flight()` devuelve la trayectoria, el ápice, la curva lateral, la altura en la barrera y la velocidad de llegada. |
| `players.js` | Humanoide procedural con esqueleto de 22 huesos y poses por parámetros (blend, mirror, gait, frames). Es el esqueleto de la jugabilidad: de él salen los puntos de contacto. Sombras falsas: una mancha de contacto y cuatro alargadas hacia las torres de noche. Borde iluminado (rim) en el material. `posePlain(a)` posa sin avatar, para medir. |
| `real.js` | Jugadores realistas: avatares **Microsoft Rocketbox (MIT)** movidos por las mismas poses y mezclados con **clips Mixamo** (`a.clip = { name, t, w, mir, rootAt }`). Solucionador sin asignaciones de memoria: rotación canónica por hueso → padre real del asset (Biped); cadera desplazada y apoyo en el césped. El esqueleto procedural queda invisible. |
| `tools/bake.mjs` | Horneado único en Chrome sin ventana. FBX → GLB indexado sin texturas (mergeVertices). Equipaciones recoloreadas por regiones UV a WebP 1024 (local rojo y blanco, visita blanco, arquero amarillo con guantes, árbitro negro). Clips Mixamo → rotaciones canónicas cuantizadas en Int16 a 30 fps. Todo va en `assets-real.js` (~2,5 MB). |
| `play.js` | La jugada (`T.whistle = 7,4`, `T.contact = 9,6`). `setup(cfg)` arma la barrera a 9,15 m, el solucionador del tiro y la carrera del pateador. `simTo(t)` hace la física, `choreo(t)` coloca y posa a todos, `keeperState(t)` maneja al arquero. Los parámetros entrenables están en `DEFAULTS` (ver Estudio). |
| `camera.js` | Director en vivo: plano general, primer plano del pateador (teleobjetivo, fov 13), balón a ras del césped (foco macro), arquero, cámara de TV que sigue el tiro con retraso y celebración cámara en mano. Repeticiones en cámara lenta: detrás del pateador con estela, detrás del arco y trayectoria con ficha de datos. Cámaras fijas: tv, detrás, arco, cenital, balón y libre. Grúa de portada dentro del estadio. `focusDist()` alimenta la profundidad de campo. |
| `post.js` | Posproceso barato (~0,6 ms a 720p): HDR media precisión + MSAA ×4; bloom por cadena de mips (13 muestras al bajar, carpa al subir); profundidad de campo por mezcla con 1/2 y 1/4 según la profundidad y una apertura que depende del fov y la distancia de foco; destello horizontal de lente; ACES; saturación; tono partido; contraste; viñeta; grano y aberración cromática leve. |
| `audio.js` | WebAudio procedural: colchón de hinchada, rugido del gol, silbato, golpe, red y palo. |
| `main.js` | Renderer (`powerPreference: 'low-power'`), cielo nocturno con estrellas, cuatro torres de luz, entorno IBL pintado en canvas y filtrado con PMREM, director, HUD de transmisión (marcador, EN VIVO, rótulos, barrido, ficha), panel de la jugada (mapa para colocar el balón, arco para elegir el destino, deslizadores), teclado y bucle con resolución adaptable. Expone `window.TL` para pruebas. |
| `studio.js` | El Estudio de escenas (abajo). Se activa con `window.STUDIO = true`; el build genera los dos HTML. |

## Jugada de referencia (valores por defecto)

- Distancia 25,8 m, lateral 5,2 m, pie derecho.
- Disparo: 99 km/h, efecto 9,5 rps, liftado 2,5 rps, destino (2,95 ; 2,12) m.
- Barrera de 4 y un «cocodrilo» tumbado detrás.
- Arquero «como en el video»: se queda clavado y apenas da un paso.
- Gol, celebración con carrera de brazos abiertos y rodillazo hacia el banderín.
- Repeticiones: detrás del pateador, detrás del arco y trayectoria con datos.
- Tiempos: la patada a ~7 s del inicio; la secuencia completa dura ~27 s.

## Segunda jugada: «Bicicleta y gol»

Se elige en el panel con «Jugada».
- **Conducción**: 15 m en 3,2 s, frenando al llegar; toques cada ~1,9 m.
- **Bicicletas**: dos de 0,42 s frente al defensor. La pierna rodea el balón de dentro hacia fuera, con el cuerpo bajo, balanceo lateral y brazos abiertos.
- **Empuje**: toque al costado de 1,5 m.
- **Remate**: 112 km/h al palo lejano.
- **Defensor**: retrocede, se come el amague y llega tarde con una estirada.
- **Arquero**: adelantado y se lanza.
- **Planos del director**:
  - en vivo: TV, a ras del césped, primer plano de la bicicleta, detrás del tirador, TV que sigue al balón y celebración;
  - repeticiones: de la bicicleta, del disparo y desde detrás del arco.
- **Escenas del Estudio**:

  | Escena | Parámetros |
  |---|---|
  | Conducción | `dribL`, `dribT` |
  | Bicicleta | `biciT`, `biciW`, `biciDip` |
  | Empuje y disparo | `pushD` |
  | Física del balón | (los mismos del tiro libre) |
  | Arquero | `gkReact` |
  | Celebración | (los mismos del tiro libre) |

- Referencia de movimiento: tráiler de PES 2013, segundos 36–48 (solo la mecánica).

## Animaciones Mixamo y apoyo en el césped

- **Velocidad natural de cada carrera**: se mide al procesar las animaciones, a partir del pie de apoyo respecto a la cadera.

  | Animación | Velocidad |
  |---|---|
  | Running | 4,8 m/s |
  | Jog | 2,0 m/s |
  | Dribble | 1,9 m/s |

- **Reloj del clip** = distancia / (v_clip · (v/v_clip)^0,4): la cadencia acompaña al avance y el pie no patina.
- **Remates** con «Soccer Penalty Kick»: últimos pasos y golpe con el pie derecho a los 0,73 s; se refleja para el zurdo. Una corrección única por jugada (`kickFix`) lleva la punta del botín del avatar al balón en el contacto.
- **Bicicleta**: la conducción pasa de Running a Dribble al frenar (< 3,6 m/s).
- **Fundido de 0,25 s** (tiempo de escena) cada vez que cambia la fuente de la pose: un clip a otro, o un clip a la pose propia.
- **Apoyo**: con el cuerpo erguido y sin salto, el pie más bajo queda siempre sobre el césped (ni flota ni se hunde). Tumbado, de rodillas o en el aire, solo se impide que se hunda.
- **Césped**: briznas de 2–5 cm, que no tapan los botines.

## Estudio de escenas: requisitos

### Modo simple (por defecto)

1. Una sola tarjeta: «Pega el link de YouTube» + **Sincronizar**. Debajo, en pequeño: «o usa un archivo de video» y «modo avanzado».
2. Al pulsar, se pide de inmediato, dentro del clic, el permiso `getDisplayMedia({ preferCurrentTab: true, audio, video })` para **compartir esta pestaña**.
3. Se carga el reproductor oficial de YouTube (IFrame API, sin controles propios, `pointer-events: none`).
4. El video se reproduce una vez a 1,5× mientras se analiza la pestaña capturada (recortada a la caja del video con `CropTarget` si existe):
   - **Audio**: energía (dB) y energía de la derivada (golpes) por cuadro.
   - **Imagen**: diferencia media de luminancia de 64×36 entre cuadros. Se mantiene el último valor cuando no llega cuadro nuevo, para no tomar cada cuadro como un corte.
   - **Autocalibración del retraso**: 0,4 s en pausa y luego play. Lo que tarda en llegar el sonido y el cambio de imagen respecto al reloj del video es el retraso de cada canal.
5. **Detección de la patada** (`detectKick`):
   - El rugido es la mayor subida sostenida de volumen (1,5 s después contra 2 s antes, > 3,5 dB).
   - Momento esperado = rugido − tiempo de vuelo simulado − 0,25 s.
   - Candidatos: picos de golpe normalizados (mediana/MAD, z > 2,2), lejos de cortes de cámara.
   - Puntaje: z/6 + 8 × (subida del movimiento de cámara) − 1,6 × |t − esperado|.
   - Sin candidatos pero con rugido: se usa el esperado.
   - Confianza: alta, media o baja.
6. Con **archivos locales** el audio se decodifica entero (OfflineAudioContext) y se analiza sin reproducir (~1,5 s).
7. Resultado:
   - la réplica (cámara del director) y el video quedan lado a lado, en bucle desde 4 s antes hasta 5 s después de la patada;
   - barra con ▶, velocidad (1×, 0,5×, 0,25×), «−0,1 s / +0,1 s», «Repetir la patada», «Otro video» y «Modo avanzado».
8. Si no hay permiso, falla YouTube o la confianza es baja: botón grande **⚡ AHORA** (también Enter o A) para tocar cuando patea; se descuentan 0,18 s de reacción.
9. YouTube **no reproduce en páginas `file://`** (error 153):
   - el estudio busca un servidor local en `http://127.0.0.1:47321/ping.js` y, si responde, salta solo a la versión servida;
   - el lanzador `abrir-estudio.command` (macOS) / `.bat` (Windows) levanta ese servidor;
   - el error 153 se explica con palabras simples, sin quedarse «Cargando…».

### Modo avanzado

- **Videos**: varios a la vez, guardados en IndexedDB con sus datos (sincronía, marcas, cámara, notas y lo entrenado).
- **Vista**: lado a lado o uno sobre otro, según qué deje cajas más grandes; o superpuesto con opacidad y mezcla «Diferencia» para alinear.
- **Línea de tiempo**: patada sincronizada, marcas por color y franjas de las escenas.
- **Escenas detectadas en la simulación**:

  | Escena | Qué se marca | Parámetros entrenables |
  |---|---|---|
  | Postura | 6 articulaciones | `stLean`, `stCrouch`, `stYaw`, `stArms` |
  | Carrera y patada | cadera o pies | `runL`, `runAng`, `runT` |
  | Física del balón | balón | `speed`, `spin`, `top`, `tz`, `ty` + desfase de sincronía |
  | Barrera | cabeza o cadera de un jugador | `wJumpT`, `wJumpH`, `wJumpD` |
  | Arquero | cadera, cabeza o manos | `gkDelay`, `gkStep`, `gkStepT` (réplica) o `gkReact` |
  | Celebración (solo si hubo gol) | cadera o cabeza | `celSpeed`, `celAng`, `celScale`, `slide` |

  Cada escena tiene botones Ver, En bucle y Entrenar.
- **Cámara de estudio**: arrastrar para orbitar, Mayús para desplazar, rueda para acercar, Alt+rueda para el lente. También deslizadores y «copiar la cámara que se ve».
- **Entrenar**:
  - error = RMS de reproyección en píxeles entre las marcas y la posición simulada del blanco (`simTo` + `choreo` + `posePlain` + `bonePos`), vista desde la cámara de estudio;
  - optimizador **Nelder–Mead** desde 5 arranques (el actual y 4 al azar), con simplex 0,3 → 0,15 → 0,06 → 0,02;
  - el desfase de sincronía solo se ajusta con el balón (en las demás escenas se confunde con sus propios tiempos);
  - se muestra el error antes y después y cada parámetro anterior junto al nuevo, con una lectura en lenguaje simple.
- **Exportar**: JSON (versión 2, con el enlace de YouTube si lo hay), importar y captura PNG lado a lado (YouTube no deja copiar sus cuadros: ahí van solo las marcas).

## Pruebas obligatorias (Chrome sin ventana, nunca visible)

- Usar el ejecutable `chrome-headless-shell` con `--use-angle=metal --use-gl=angle`.
- La jugada completa en vivo y en repetición sin errores en consola:

  | Momento | Segundo |
  |---|---|
  | en vivo | 0 |
  | repetición 1 | 15,4 |
  | repetición 2 | 20,9 |
  | repetición 3 | 25,0 |
  | final | 27,2 |

- Cuatro casos de resultado con error de llegada 0,000:
  - arquero muy rápido → ataja;
  - sin barrera, tiro bajo → ataja;
  - tiro rasante al palo largo → gol;
  - tiro desde la izquierda → gol.
- Rendimiento: ~3 ms de GPU por cuadro a 720p con posproceso y avatares; ~1 ms de CPU.
- Estudio:
  - video sintético generado por el propio motor con parámetros conocidos: el entrenamiento del balón baja de 112 px a ~0 px;
  - cada escena vuelve a sus valores reales desde marcas sintéticas;
  - sincronía automática en un video de prueba con hinchada, silbato, golpe y rugido: archivo 7,00 s exacto, captura en vivo 7,04 s (real 7,00).

## Criterios de aceptación

- Se ve como una transmisión nocturna de TV real: bloom en focos y LED, desenfoque de teleobjetivo, gradación, viñeta, jugadores con piel y equipación de textura y movimientos capturados.
- Fluido a 60 fps enchufado y a 30 fps con batería, sin calentar la máquina.
- Una persona sin conocimientos técnicos pega un link, pulsa Sincronizar y ve la réplica al lado del video, sincronizada, sin leer instrucciones.
