import './style.css'

document.querySelector('#app').innerHTML = `
  <div class="game">
    <header>
      <div class="logo">PARALLAX<span>.</span></div>
      <div id="world">WORLD A</div>
    </header>
    <div class="hud">
      <span id="status">MISSION: ACTIVATE THE SWITCH</span>
      <span id="timer">TIME 00:00.0</span>
      <span id="crystal">CORE: 0/1</span>
    </div>
    <div id="quest" class="quest"></div>
    <main>
      <canvas id="game" width="900" height="560"></canvas>
      <div id="dialogue" class="dialogue hidden">
        <div class="dialogue-header">
          <div class="dialogue-icon">!</div>
          <div>
            <div class="dialogue-label">INCOMING TRANSMISSION</div>
            <div class="dialogue-title">PARALLAX // TERMINAL</div>
          </div>
          <div class="dialogue-status">CONNECTED</div>
        </div>

        <div class="dialogue-line"></div>

        <div id="dialogue-text"></div>

        <div class="dialogue-footer">
          <span>ENCRYPTED MESSAGE</span>
          <span class="dialogue-hint">[ SPACE ] CLOSE</span>
        </div>
      </div>
    </main>
    <footer>
      <span>W A S D : MOVE</span>
      <span>E : SHIFT REALITY</span>
      <span>F : INTERACT</span>
      <span>R : RESTART</span>
      <span id="sound">M : SOUND ON</span>
    </footer>
  </div>
`

const canvas = document.querySelector('#game')
const ctx = canvas.getContext('2d')
const worldText = document.querySelector('#world')
const statusText = document.querySelector('#status')
const crystalText = document.querySelector('#crystal')
const timerText = document.querySelector('#timer')
const soundText = document.querySelector('#sound')
const questEl = document.querySelector('#quest')
const dialogue = document.querySelector('#dialogue')
const dialogueText = document.querySelector('#dialogue-text')
const dialogueHint = document.querySelector('.dialogue-hint')

/* ------------------------------------------------------------------ */
/*  SOUND (Web Audio, no files needed)                                 */
/* ------------------------------------------------------------------ */

let audioCtx = null
let muted = false

function getAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)()
    } catch {
      return null
    }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume()
  return audioCtx
}

function tone(freq, dur, opts = {}) {
  if (muted) return
  const ac = getAudio()
  if (!ac) return

  const { type = 'square', vol = 0.06, slide = 0, delay = 0 } = opts
  const t = ac.currentTime + delay

  const osc = ac.createOscillator()
  const gain = ac.createGain()

  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (slide) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur)
  }

  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)

  osc.connect(gain)
  gain.connect(ac.destination)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

const sfx = {
  shift() {
    tone(300, 0.22, { type: 'sawtooth', slide: 900, vol: 0.05 })
    tone(900, 0.15, { type: 'sine', slide: 200, vol: 0.04, delay: 0.1 })
  },
  blocked() {
    tone(140, 0.18, { type: 'square', vol: 0.07 })
    tone(110, 0.22, { type: 'square', vol: 0.07, delay: 0.12 })
  },
  switchOn() {
    ;[440, 660, 880].forEach((f, i) =>
      tone(f, 0.14, { type: 'triangle', vol: 0.07, delay: i * 0.09 })
    )
  },
  data() {
    tone(880, 0.08, { type: 'sine', vol: 0.06 })
    tone(1175, 0.14, { type: 'sine', vol: 0.06, delay: 0.09 })
  },
  station() {
    ;[330, 440, 554, 660, 880].forEach((f, i) =>
      tone(f, 0.2, { type: 'triangle', vol: 0.07, delay: i * 0.1 })
    )
    tone(1320, 0.7, { type: 'sine', vol: 0.05, delay: 0.5 })
  },
  core() {
    ;[523, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.16, { type: 'sine', vol: 0.08, delay: i * 0.07 })
    )
  },
  open() {
    tone(700, 0.06, { type: 'sine', vol: 0.04 })
  },
  win() {
    ;[523, 659, 784, 1047, 1319].forEach((f, i) =>
      tone(f, 0.22, { type: 'triangle', vol: 0.07, delay: i * 0.12 })
    )
  }
}

/* ------------------------------------------------------------------ */
/*  STATE                                                              */
/* ------------------------------------------------------------------ */

let levelIndex = 0
let level = null
let worlds = []
let terminals = []
let redBlocks = []
let core = null
let door = null
let switchPuzzle = null
let puzzleGate = null

let world = 0
let dialogueOpen = false
let gateOpen = false
let collected = false
let won = false
let shiftEffect = 0
let animation = 0
let facing = 1
let blockedTimer = 0
let backdrops = []

// Sector 02 quest state
let dataFound = false
let nodesOn = []
let stationRestored = false

// Sector 03 state
let pickupsGot = []
let ending = null
let choiceDef = null

// timer
let elapsed = 0
let started = false
const levelTimes = []
const BEST_KEY = 'parallax-best-v1'
let newRecord = false

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY)) || {}
  } catch {
    return {}
  }
}

function saveBest(b) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b))
  } catch {
    // ignore storage errors
  }
}

let best = loadBest()

const player = { x: 90, y: 290, speed: 3 }
const keys = {}

function val(x) {
  return typeof x === 'function' ? x() : x
}

function nodesCount() {
  return nodesOn.filter(Boolean).length
}

function pickupsCount() {
  return pickupsGot.filter(Boolean).length
}

function formatTime(ms) {
  const total = Math.floor(ms / 100)
  const tenths = total % 10
  const secs = Math.floor(total / 10) % 60
  const mins = Math.floor(total / 600)
  return (
    String(mins).padStart(2, '0') + ':' +
    String(secs).padStart(2, '0') + '.' + tenths
  )
}

function totalTime() {
  return levelTimes.reduce((sum, t) => sum + (t || 0), 0)
}

/* ------------------------------------------------------------------ */
/*  LEVEL DATA                                                         */
/* ------------------------------------------------------------------ */

const styleA = {
  name: 'WORLD A',
  bg: '#101820',
  grid: '#263846',
  wall: '#29475a',
  glow: '#40e0d0'
}

const styleB = {
  name: 'WORLD B',
  bg: '#190e29',
  grid: '#42205c',
  wall: '#6834a0',
  glow: '#d78aff'
}

const levels = [
  /* -------------------------- SECTOR 01 -------------------------- */
  {
    sector: 'SECTOR 01',
    epilogue: 'Something on the other side noticed you.',
    start: { x: 90, y: 290 },
    core: { x: 750, y: 280, world: 1 },
    door: { x: 830, y: 280, w: 30, h: 70 },
    switch: { x: 460, y: 280, world: 0 },
    gate: { x: 680, y: 30, w: 25, h: 500 },
    gateLabel: 'LOCK',
    bridge: true,
    quest: null,
    switchText:
      'SYSTEM: Power restored.\n\nUNKNOWN VOICE: You should not have activated that switch.\n\nSYSTEM: An energy bridge has appeared in the parallel reality. Someone is still connected to this facility.',
    steps: [
      {
        label: 'ACTIVATE SWITCH',
        status: 'MISSION: ACTIVATE THE SWITCH',
        done: () => gateOpen
      },
      {
        label: 'RETRIEVE CORE',
        status: 'MISSION: FIND THE ENERGY CORE',
        done: () => collected
      },
      {
        label: 'REACH EXIT',
        status: 'MISSION: REACH THE EXIT',
        done: () => won
      }
    ],
    redBlocks: [
      { x: 270, y: 80, w: 35, h: 110 },
      { x: 450, y: 390, w: 35, h: 90 },
      { x: 740, y: 80, w: 35, h: 100 }
    ],
    terminals: [
      {
        x: 280, y: 280, world: 0,
        title: 'RESEARCH LOG 01',
        text: 'DAY 17. The experiment was successful. We discovered a second reality existing alongside ours. However, something on the other side seems to be watching us.'
      },
      {
        x: 460, y: 280, world: 1,
        title: 'UNKNOWN SIGNAL',
        text: 'SIGNAL DETECTED. It is not a machine. It is not human. It knows about the experiment. WARNING: DO NOT OPEN THE GATE.'
      }
    ],
    worlds: [
      {
        ...styleA,
        walls: [
          { x: 180, y: 80, w: 55, h: 190 },
          { x: 180, y: 330, w: 55, h: 150 },
          { x: 360, y: 80, w: 55, h: 150 },
          { x: 360, y: 310, w: 55, h: 170 },
          { x: 550, y: 80, w: 55, h: 190 },
          { x: 550, y: 350, w: 55, h: 130 }
        ]
      },
      {
        ...styleB,
        walls: [
          { x: 180, y: 80, w: 55, h: 100 },
          { x: 180, y: 240, w: 55, h: 240 },
          { x: 360, y: 80, w: 55, h: 220 },
          { x: 360, y: 380, w: 55, h: 100 },
          { x: 550, y: 80, w: 55, h: 100 },
          { x: 550, y: 220, w: 55, h: 260 }
        ]
      }
    ]
  },

  /* -------------------------- SECTOR 02 -------------------------- */
  // Barriers exist in only one reality at a time.
  // Quest: read the data terminal -> activate node A (world A) and node B
  // (world B) -> restore the signal station (world A) -> core -> exit.
  {
    sector: 'SECTOR 02',
    epilogue: 'The signal is out. Someone is listening.',
    start: { x: 90, y: 290 },
    core: { x: 760, y: 280, world: 0 },
    door: { x: 830, y: 280, w: 30, h: 70 },
    switch: null,
    gate: { x: 680, y: 30, w: 25, h: 500 },
    gateLabel: 'NO SIGNAL',
    bridge: false,
    quest: {
      nodes: [
        { x: 515, y: 440, world: 0, label: 'NODE A', title: 'CONTROL NODE A' },
        { x: 620, y: 470, world: 1, label: 'NODE B', title: 'CONTROL NODE B' }
      ],
      station: { x: 630, y: 300, world: 0 },
      restoreText:
        'SYSTEM: Signal station restored. Transmitting on all frequencies.\n\nUNKNOWN VOICE: At last. Thank you for opening the way.\n\nSYSTEM: The gate has been unlocked. An Energy Core signature was detected beyond it.'
    },
    steps: [
      {
        label: 'FIND DATA',
        status: 'MISSION: FIND THE STATION DATA TERMINAL',
        done: () => dataFound
      },
      {
        label: () => 'ACTIVATE NODES ' + nodesCount() + '/' + nodesOn.length,
        status: () =>
          'MISSION: ACTIVATE THE CONTROL NODES (' + nodesCount() + '/' + nodesOn.length + ')',
        done: () => nodesOn.length > 0 && nodesCount() === nodesOn.length
      },
      {
        label: 'RESTORE STATION',
        status: 'MISSION: RESTORE THE SIGNAL STATION',
        done: () => stationRestored
      },
      {
        label: 'GET CORE',
        status: 'MISSION: RETRIEVE THE ENERGY CORE',
        done: () => collected
      },
      {
        label: 'EXIT',
        status: 'MISSION: REACH THE EXIT',
        done: () => won
      }
    ],
    redBlocks: [
      { x: 630, y: 90, w: 35, h: 90 },
      { x: 770, y: 400, w: 35, h: 80 }
    ],
    terminals: [
      {
        x: 150, y: 290, world: 0,
        title: 'MISSION BRIEFING',
        text: 'SECTOR 02 // BRIEFING\n\n1. Find the terminal holding the signal station data.\n2. Activate the two control nodes, one in each reality.\n3. Restore the signal station.\n4. Recover the Energy Core and leave through the exit.'
      },
      {
        x: 230, y: 290, world: 1,
        title: 'UNKNOWN SIGNAL',
        text: 'YOU ARE CLOSER NOW. THE STATION IS HOW I SPEAK TO YOU. WAKE IT, AND I WILL OPEN THE WAY. DO NOT TRUST THE SYSTEM.'
      },
      {
        x: 330, y: 290, world: 0,
        title: 'RESEARCH LOG 02',
        text: 'DAY 31. The barriers only exist in one reality at a time. Cross over, walk through, and cross back. The signal station was our last link to the other side. We shut it down for a reason.'
      },
      {
        x: 420, y: 290, world: 0,
        gives: 'data',
        title: 'STATION DATA',
        text: 'DATA RECOVERED // SIGNAL STATION.\n\nThe station needs two control nodes online, one in each reality. Only then will the tower answer.\n\nUNKNOWN VOICE: Do not wake it up.\n\nSYSTEM: Station data downloaded.'
      }
    ],
    worlds: [
      {
        ...styleA,
        walls: [
          { x: 250, y: 30, w: 40, h: 500 },
          { x: 340, y: 80, w: 45, h: 120 },
          { x: 340, y: 390, w: 45, h: 90 },
          { x: 540, y: 100, w: 45, h: 110 },
          { x: 540, y: 400, w: 45, h: 80 }
        ]
      },
      {
        ...styleB,
        walls: [
          { x: 450, y: 30, w: 40, h: 500 },
          { x: 150, y: 100, w: 45, h: 110 },
          { x: 150, y: 380, w: 45, h: 100 },
          { x: 340, y: 120, w: 45, h: 90 },
          { x: 340, y: 380, w: 45, h: 100 },
          { x: 540, y: 100, w: 45, h: 110 },
          { x: 540, y: 380, w: 45, h: 60 }
        ]
      }
    ]
  },

  /* -------------------------- SECTOR 03 -------------------------- */
  // Finale. Three memory fragments open the archive gate, then the core
  // asks you to choose: release it or contain it.
  {
    sector: 'SECTOR 03',
    epilogue: () =>
      ending === 'release'
        ? 'ENDING: RELEASED. Both realities are open to each other.'
        : 'ENDING: CONTAINED. The other side is silent again.',
    start: { x: 90, y: 290 },
    core: { x: 760, y: 280, world: 1 },
    door: { x: 830, y: 280, w: 30, h: 70 },
    switch: null,
    gate: { x: 680, y: 30, w: 25, h: 500 },
    gateLabel: 'SEALED',
    bridge: false,
    quest: null,
    pickups: [
      { x: 400, y: 440, world: 0 },
      { x: 540, y: 440, world: 1 },
      { x: 650, y: 450, world: 1 }
    ],
    pickupsOpenGate: true,
    pickupsDoneText:
      'SYSTEM: All memory fragments recovered. Archive gate unlocked.\n\nUNKNOWN VOICE: Those are mine. Bring them to the core.',
    choice: {
      title: 'THE CORE',
      text:
        'The Energy Core is not a power source. It is a mind that was locked between two realities.\n\nUNKNOWN VOICE: You gave me a signal. You gave me my memories. Now give me a choice.\n\nRelease me, or contain me. Either way, you will leave.',
      options: [
        {
          id: 'release',
          label: 'RELEASE',
          title: 'RELEASED',
          result:
            'You break the lock. The core dissolves into light, and every barrier in the facility fades at once.\n\nUNKNOWN VOICE: Thank you. Both worlds are open now.'
        },
        {
          id: 'contain',
          label: 'CONTAIN',
          title: 'CONTAINED',
          result:
            'You seal the core inside its housing. The voice falls silent and the barriers between the realities lock again.\n\nSYSTEM: Containment stable. The facility is safe, for now.'
        }
      ]
    },
    steps: [
      {
        label: () => 'FRAGMENTS ' + pickupsCount() + '/' + pickupsGot.length,
        status: () =>
          'MISSION: RECOVER THE MEMORY FRAGMENTS (' + pickupsCount() + '/' + pickupsGot.length + ')',
        done: () => pickupsGot.length > 0 && pickupsCount() === pickupsGot.length
      },
      {
        label: 'FACE THE CORE',
        status: 'MISSION: REACH THE CORE CHAMBER',
        done: () => collected
      },
      {
        label: 'EXIT',
        status: 'MISSION: REACH THE EXIT',
        done: () => won
      }
    ],
    redBlocks: [
      { x: 630, y: 90, w: 35, h: 90 },
      { x: 770, y: 400, w: 35, h: 80 }
    ],
    terminals: [
      {
        x: 150, y: 290, world: 0,
        title: 'RESEARCH LOG 03',
        text: 'DAY 44. The core was never a power source. It was a mind trapped between two realities. We kept it locked and called it energy.'
      },
      {
        x: 330, y: 290, world: 1,
        title: 'UNKNOWN SIGNAL',
        text: 'YOU HEARD ME WHEN YOU WOKE THE STATION. FIND THE FRAGMENTS. THEY ARE WHAT THEY TOOK FROM ME.'
      },
      {
        x: 520, y: 290, world: 0,
        title: 'ARCHIVE NOTE',
        text: 'The memory fragments are keys. Gather all three and the archive gate will open. What waits inside is not ours to keep.'
      }
    ],
    worlds: [
      {
        ...styleA,
        walls: [
          { x: 450, y: 30, w: 40, h: 500 },
          { x: 330, y: 80, w: 45, h: 110 },
          { x: 330, y: 390, w: 45, h: 90 },
          { x: 520, y: 90, w: 45, h: 110 },
          { x: 520, y: 390, w: 45, h: 80 }
        ]
      },
      {
        ...styleB,
        walls: [
          { x: 250, y: 30, w: 40, h: 500 },
          { x: 580, y: 30, w: 40, h: 500 },
          { x: 150, y: 100, w: 45, h: 110 },
          { x: 150, y: 380, w: 45, h: 100 },
          { x: 350, y: 100, w: 45, h: 100 },
          { x: 350, y: 400, w: 45, h: 80 },
          { x: 500, y: 80, w: 40, h: 90 }
        ]
      }
    ]
  }
]

/* ------------------------------------------------------------------ */
/*  DIALOGUE                                                           */
/* ------------------------------------------------------------------ */

let typingTimer = null
let fullText = ''
let typingDone = true

function openDialogue(terminal) {
  dialogueOpen = true
  dialogue.classList.remove('hidden')
  dialogue.style.setProperty('--accent', worlds[world].glow)

  dialogue.querySelector('.dialogue-title').textContent =
    'PARALLAX // ' + terminal.title

  sfx.open()
  startTyping(terminal.text)
}

function startTyping(text) {
  clearInterval(typingTimer)
  fullText = text
  typingDone = false
  dialogue.classList.add('typing')
  dialogueHint.textContent = '[ SPACE ] SKIP'
  dialogueText.textContent = ''

  let i = 0
  typingTimer = setInterval(() => {
    i++
    dialogueText.textContent = fullText.slice(0, i)
    if (i >= fullText.length) finishTyping()
  }, 18)
}

function finishTyping() {
  clearInterval(typingTimer)
  typingTimer = null
  typingDone = true
  dialogue.classList.remove('typing')
  dialogueText.textContent = fullText
  dialogueHint.textContent = choiceDef
    ? choiceDef.options.map((o, i) => '[' + (i + 1) + '] ' + o.label).join('   ')
    : '[ SPACE ] CLOSE'
}

function closeDialogue() {
  clearInterval(typingTimer)
  typingTimer = null
  typingDone = true
  choiceDef = null
  dialogueOpen = false
  dialogue.classList.remove('typing')
  dialogue.classList.add('hidden')
}

function openChoice(def) {
  choiceDef = def
  openDialogue({ title: def.title, text: def.text })
}

function pickChoice(i) {
  const opt = choiceDef.options[i]

  closeDialogue()
  ending = opt.id
  collected = true
  sfx.core()
  updateHUD()
  openDialogue({ title: opt.title, text: opt.result })
}

/* ------------------------------------------------------------------ */
/*  HUD                                                                */
/* ------------------------------------------------------------------ */

function renderQuest() {
  let activeFound = false

  const html = level.steps
    .map(step => {
      let cls = ''
      let icon = '○'

      if (step.done()) {
        cls = 'done'
        icon = '✓'
      } else if (!activeFound) {
        cls = 'active'
        icon = '▶'
        activeFound = true
      }

      return `<span class="${cls}">${icon} ${val(step.label)}</span>`
    })
    .join('')

  if (questEl.innerHTML !== html) questEl.innerHTML = html
}

function updateHUD() {
  worldText.textContent = worlds[world].name
  crystalText.textContent = collected ? 'CORE: 1/1' : 'CORE: 0/1'

  const active = level.steps.find(step => !step.done())
  statusText.textContent = won
    ? 'MISSION COMPLETE!'
    : active
      ? val(active.status)
      : 'MISSION: REACH THE EXIT'

  renderQuest()
}

function updateTimerHUD() {
  const text = 'TIME ' + formatTime(elapsed)
  if (timerText.textContent !== text) timerText.textContent = text
}

/* ------------------------------------------------------------------ */
/*  STATIC BACKDROPS (rendered once per level, reused every frame)     */
/* ------------------------------------------------------------------ */

function renderBackdrop(w) {
  const off = document.createElement('canvas')
  off.width = 900
  off.height = 560
  const c = off.getContext('2d')

  c.fillStyle = w.bg
  c.fillRect(0, 0, 900, 560)

  c.strokeStyle = w.grid
  c.lineWidth = 1
  c.beginPath()
  for (let x = 30; x <= 870; x += 40) {
    c.moveTo(x + 0.5, 30)
    c.lineTo(x + 0.5, 530)
  }
  for (let y = 30; y <= 530; y += 40) {
    c.moveTo(30, y + 0.5)
    c.lineTo(870, y + 0.5)
  }
  c.stroke()

  c.strokeStyle = w.glow
  c.lineWidth = 4
  c.strokeRect(30, 30, 840, 500)

  w.walls.forEach(o => {
    c.fillStyle = w.wall
    c.fillRect(o.x, o.y, o.w, o.h)
    c.strokeStyle = w.glow
    c.lineWidth = 2
    c.strokeRect(o.x, o.y, o.w, o.h)
  })

  return off
}

/* ------------------------------------------------------------------ */
/*  LEVEL LOADING                                                      */
/* ------------------------------------------------------------------ */

function loadLevel(index) {
  levelIndex = index
  level = levels[index]
  worlds = level.worlds
  terminals = level.terminals
  redBlocks = level.redBlocks
  core = level.core
  door = level.door
  switchPuzzle = level.switch
  puzzleGate = level.gate
  backdrops = worlds.map(renderBackdrop)

  player.x = level.start.x
  player.y = level.start.y

  world = 0
  gateOpen = false
  collected = false
  won = false
  dataFound = false
  stationRestored = false
  nodesOn = level.quest ? level.quest.nodes.map(() => false) : []
  pickupsGot = (level.pickups || []).map(() => false)
  ending = null

  shiftEffect = 0
  blockedTimer = 0
  animation = 0
  facing = 1
  newRecord = false

  elapsed = 0
  started = false
  levelTimes[index] = undefined

  for (const k of ['w', 'a', 's', 'd']) keys[k] = false

  closeDialogue()
  updateHUD()
  updateTimerHUD()
}

function restartLevel() {
  loadLevel(levelIndex)
}

function nextLevel() {
  if (levelIndex < levels.length - 1) {
    loadLevel(levelIndex + 1)
  } else {
    levelTimes.length = 0
    loadLevel(0)
  }
}

/* ------------------------------------------------------------------ */
/*  COLLISION & INTERACTION                                            */
/* ------------------------------------------------------------------ */

function collides(x, y, current) {
  if (
    x - 11 < 30 || x + 11 > 870 ||
    y - 11 < 30 || y + 11 > 530
  ) return true

  const hitWall = current.walls.some(w =>
    x + 11 > w.x && x - 11 < w.x + w.w &&
    y + 11 > w.y && y - 11 < w.y + w.h
  )

  const hitGate = !gateOpen &&
    x + 11 > puzzleGate.x &&
    x - 11 < puzzleGate.x + puzzleGate.w &&
    y + 11 > puzzleGate.y &&
    y - 11 < puzzleGate.y + puzzleGate.h

  const hitRedBlock = redBlocks.some(w =>
    x + 11 > w.x && x - 11 < w.x + w.w &&
    y + 11 > w.y && y - 11 < w.y + w.h
  )

  return hitWall || hitGate || hitRedBlock
}

// Nearest interactable object in the current world, within 45px.
function findInteractable() {
  let found = null
  let bestDist = 45

  const consider = (type, obj, index) => {
    if (!obj || obj.world !== world) return
    const d = Math.hypot(player.x - obj.x, player.y - obj.y)
    if (d < bestDist) {
      bestDist = d
      found = { type, obj, index }
    }
  }

  consider('switch', switchPuzzle)

  if (level.quest) {
    level.quest.nodes.forEach((n, i) => consider('node', n, i))
    consider('station', level.quest.station)
  }

  terminals.forEach(t => consider('terminal', t))

  return found
}

function deny(text) {
  sfx.blocked()
  openDialogue({ title: 'ACCESS DENIED', text })
}

function interact(target) {
  const { type, obj, index } = target
  started = true

  switch (type) {
    case 'terminal': {
      if (obj.gives === 'data' && !dataFound) {
        dataFound = true
        sfx.data()
        updateHUD()
      }
      openDialogue(obj)
      break
    }

    case 'switch': {
      if (gateOpen) break
      gateOpen = true
      sfx.switchOn()
      updateHUD()
      openDialogue({ title: 'ENERGY SWITCH', text: level.switchText })
      break
    }

    case 'node': {
      if (nodesOn[index]) {
        openDialogue({
          title: obj.title,
          text: 'SYSTEM: This control node is already online.'
        })
        break
      }

      if (!dataFound) {
        deny('SYSTEM: Control node locked.\n\nStation data missing. Find the data terminal first.')
        break
      }

      nodesOn[index] = true
      sfx.switchOn()
      updateHUD()

      const n = nodesCount()
      const total = nodesOn.length

      openDialogue({
        title: obj.title + ' ONLINE',
        text:
          'SYSTEM: ' + obj.title + ' is now online.\n\nSYSTEM: ' +
          n + ' of ' + total + ' control nodes active.' +
          (n === total
            ? '\n\nSYSTEM: The signal station can now be restored.'
            : '\n\nSYSTEM: The other node is in the opposite reality.')
      })
      break
    }

    case 'station': {
      if (stationRestored) {
        openDialogue({
          title: 'SIGNAL STATION',
          text: 'SYSTEM: Station online. Signal stable.'
        })
        break
      }

      if (!dataFound) {
        deny('SYSTEM: Signal station locked.\n\nStation data missing. Find the data terminal first.')
        break
      }

      if (nodesCount() < nodesOn.length) {
        deny(
          'SYSTEM: Signal station offline.\n\nControl nodes active: ' +
          nodesCount() + ' of ' + nodesOn.length +
          '. Activate both nodes first.'
        )
        break
      }

      stationRestored = true
      gateOpen = true
      sfx.station()
      updateHUD()
      openDialogue({
        title: 'SIGNAL STATION',
        text: level.quest.restoreText
      })
      break
    }
  }
}

/* ------------------------------------------------------------------ */
/*  INPUT                                                              */
/* ------------------------------------------------------------------ */

window.addEventListener('keydown', e => {
  const key = e.key.toLowerCase()

  getAudio()

  if (key === 'm' && !e.repeat) {
    muted = !muted
    soundText.textContent = muted ? 'M : SOUND OFF' : 'M : SOUND ON'
    sfx.open()
    return
  }

  keys[key] = true

  if (dialogueOpen) {
    if (choiceDef) {
      e.preventDefault()
      if (e.repeat) return

      if (!typingDone) {
        if (key === ' ' || key === 'enter') finishTyping()
      } else if (key === '1' || key === '2') {
        pickChoice(Number(key) - 1)
      }
      return
    }

    if (key === ' ' || key === 'enter' || key === 'escape') {
      e.preventDefault()
      if (e.repeat) return

      if (!typingDone && key !== 'escape') finishTyping()
      else closeDialogue()
    }
    return
  }

  if (['w', 'a', 's', 'd', ' ', 'enter'].includes(key)) {
    e.preventDefault()
  }

  if (key === 'enter' && won && !e.repeat) {
    nextLevel()
    return
  }

  if (key === 'e' && !e.repeat && !won) {
    const target = 1 - world

    if (collides(player.x, player.y, worlds[target])) {
      blockedTimer = 60
      sfx.blocked()
      return
    }

    world = target
    shiftEffect = 24
    started = true
    sfx.shift()
    updateHUD()
  }

  if (key === 'f' && !e.repeat && !won) {
    const target = findInteractable()
    if (target) interact(target)
  }

  if (key === 'r' && !e.repeat) restartLevel()
})

window.addEventListener('keyup', e => {
  keys[e.key.toLowerCase()] = false
})

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false
})

/* ------------------------------------------------------------------ */
/*  UPDATE                                                             */
/* ------------------------------------------------------------------ */

function update(dt) {
  if (won || dialogueOpen) return

  let dx = 0
  let dy = 0

  if (keys['w']) dy--
  if (keys['s']) dy++
  if (keys['a']) dx--
  if (keys['d']) dx++

  if (dx && dy) {
    dx *= 0.707
    dy *= 0.707
  }

  if (dx || dy) started = true
  if (started) elapsed += dt

  const current = worlds[world]
  const nx = player.x + dx * player.speed
  const ny = player.y + dy * player.speed

  if (!collides(nx, player.y, current)) player.x = nx
  if (!collides(player.x, ny, current)) player.y = ny

  if (dx < 0) facing = -1
  if (dx > 0) facing = 1

  if (dx || dy) animation += 0.35

  // Memory fragments
  const pickups = level.pickups || []

  pickups.forEach((p, i) => {
    if (pickupsGot[i] || p.world !== world) return
    if (Math.hypot(player.x - p.x, player.y - p.y) >= 25) return

    pickupsGot[i] = true
    sfx.core()

    if (pickupsCount() === pickups.length && level.pickupsOpenGate) {
      gateOpen = true
      sfx.station()
      updateHUD()
      openDialogue({ title: 'ARCHIVE', text: level.pickupsDoneText })
    } else {
      updateHUD()
    }
  })

  if (dialogueOpen) return

  if (
    !collected && world === core.world &&
    Math.hypot(player.x - core.x, player.y - core.y) < 25
  ) {
    if (level.choice) {
      openChoice(level.choice)
      return
    }

    collected = true
    sfx.core()
    updateHUD()
  }

  if (
    collected &&
    player.x + 11 > door.x &&
    player.x - 11 < door.x + door.w &&
    player.y + 11 > door.y &&
    player.y - 11 < door.y + door.h
  ) {
    won = true
    levelTimes[levelIndex] = elapsed

    const prev = best[levelIndex]
    newRecord = prev !== undefined && elapsed < prev
    if (prev === undefined || elapsed < prev) {
      best[levelIndex] = elapsed
      saveBest(best)
    }

    updateHUD()
    sfx.win()
  }

  if (shiftEffect > 0) shiftEffect--
  if (blockedTimer > 0) blockedTimer--
}

/* ------------------------------------------------------------------ */
/*  DRAW                                                               */
/* ------------------------------------------------------------------ */

function drawPlayer() {
  const c = worlds[world].glow
  const moving = keys['w'] || keys['a'] || keys['s'] || keys['d']
  const swing = moving ? Math.sin(animation * 1.5) * 5 : 0
  const bob = moving ? Math.abs(Math.sin(animation * 1.5)) * 3 : 0

  ctx.save()
  ctx.translate(player.x, player.y - bob)
  ctx.scale(facing, 1)

  ctx.fillStyle = 'rgba(0,0,0,0.45)'
  ctx.fillRect(-13, 15, 27, 5)

  ctx.fillStyle = '#29233f'
  ctx.fillRect(-14, -10, 7, 19)
  ctx.fillStyle = '#6042a0'
  ctx.fillRect(-15, -8, 5, 13)

  ctx.fillStyle = '#40e0d0'
  ctx.shadowColor = '#40e0d0'
  ctx.shadowBlur = 9
  ctx.fillRect(-15, -5, 4, 7)
  ctx.shadowBlur = 0

  ctx.fillStyle = '#25283d'
  ctx.fillRect(-7, 5 + swing, 6, 10)
  ctx.fillRect(2, 5 - swing, 6, 10)

  ctx.fillStyle = '#111321'
  ctx.fillRect(-9, 13 + swing, 9, 4)
  ctx.fillRect(1, 13 - swing, 9, 4)

  ctx.fillStyle = '#7545aa'
  ctx.fillRect(-9, -8, 18, 17)

  ctx.fillStyle = '#a77be0'
  ctx.fillRect(-9, -7, 4, 13)
  ctx.fillRect(5, -7, 4, 13)

  ctx.fillStyle = '#40e0d0'
  ctx.fillRect(-7, 6, 14, 3)

  ctx.fillStyle = '#d6a68e'
  ctx.fillRect(-12, -5 + swing * 0.6, 4, 11)
  ctx.fillRect(8, -5 - swing * 0.6, 4, 11)

  ctx.fillStyle = '#28233d'
  ctx.fillRect(-13, 5 + swing * 0.6, 5, 5)
  ctx.fillRect(8, 5 - swing * 0.6, 5, 5)

  ctx.fillStyle = '#ffe66d'
  ctx.fillRect(9, -3 - swing * 0.6, 4, 5)

  ctx.fillStyle = '#d6a68e'
  ctx.fillRect(-3, -12, 7, 5)

  ctx.fillStyle = '#e5b69c'
  ctx.fillRect(-7, -21, 14, 13)

  ctx.fillStyle = '#211c35'
  ctx.fillRect(-9, -24, 18, 8)
  ctx.fillRect(-8, -18, 4, 6)
  ctx.fillRect(4, -18, 5, 5)
  ctx.fillRect(-5, -25, 5, 3)

  ctx.fillStyle = '#171522'
  ctx.fillRect(2, -16, 3, 3)

  ctx.fillStyle = '#51416f'
  ctx.fillRect(-5, -22, 5, 2)

  ctx.fillStyle = c
  ctx.fillRect(-10, -8, 2, 13)
  ctx.fillRect(8, -8, 2, 13)

  ctx.restore()
}

function drawNode(n, i) {
  const on = nodesOn[i]
  const color = on ? '#54e38e' : '#e0a43c'

  ctx.save()
  ctx.fillStyle = '#182b40'
  ctx.fillRect(n.x - 14, n.y - 17, 28, 34)

  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.strokeRect(n.x - 14, n.y - 17, 28, 34)

  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = on ? 16 : 6
  ctx.fillRect(n.x - 7, n.y - 10, 14, 14)
  ctx.shadowBlur = 0

  ctx.fillStyle = '#ffffff'
  ctx.font = '11px monospace'
  ctx.textAlign = 'center'
  ctx.fillText(n.label + (on ? ' ON' : ''), n.x, n.y - 28)
  ctx.restore()
}

function drawStation(s) {
  const ready = dataFound && nodesCount() === nodesOn.length
  const color = stationRestored ? '#54e38e' : ready ? '#e0a43c' : '#e05b65'

  ctx.save()

  ctx.fillStyle = '#182b40'
  ctx.fillRect(s.x - 18, s.y + 4, 36, 16)
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.strokeRect(s.x - 18, s.y + 4, 36, 16)

  ctx.fillStyle = '#233a52'
  ctx.fillRect(s.x - 5, s.y - 30, 10, 36)
  ctx.strokeRect(s.x - 5, s.y - 30, 10, 36)

  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = stationRestored ? 18 : 8
  ctx.beginPath()
  ctx.arc(s.x, s.y - 36, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.shadowBlur = 0

  if (stationRestored) {
    const t = (Date.now() / 700) % 1
    for (let k = 0; k < 2; k++) {
      const p = (t + k * 0.5) % 1
      ctx.strokeStyle = `rgba(84,227,142,${(1 - p) * 0.6})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(s.x, s.y - 36, 8 + p * 34, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = '11px monospace'
  ctx.textAlign = 'center'
  ctx.fillText(stationRestored ? 'STATION ONLINE' : 'STATION OFFLINE', s.x, s.y - 56)

  ctx.restore()
}

function drawPrompt(target) {
  if (!target) return

  const { type, obj, index } = target
  let text = null
  let y = obj.y - 46

  if (type === 'terminal') {
    text = '[F] READ'
    y = obj.gives && !dataFound ? obj.y - 48 : obj.y - 28
  } else if (type === 'switch') {
    text = gateOpen ? null : '[F] ACTIVATE'
  } else if (type === 'node') {
    text = nodesOn[index] ? null : '[F] ACTIVATE'
  } else if (type === 'station') {
    text = stationRestored ? null : '[F] RESTORE'
    y = obj.y - 72
  }

  if (!text) return

  ctx.fillStyle = '#ffffff'
  ctx.font = '11px monospace'
  ctx.textAlign = 'center'
  ctx.fillText(text, obj.x, y)
  ctx.textAlign = 'left'
}

function drawWinScreen() {
  const pulse = 1 + Math.sin(Date.now() / 250) * 0.08
  const isLast = levelIndex === levels.length - 1

  ctx.fillStyle = 'rgba(5,8,18,0.88)'
  ctx.fillRect(0, 0, 900, 560)

  ctx.save()
  ctx.translate(450, 150)
  ctx.rotate(Math.PI / 4)
  ctx.scale(pulse, pulse)

  ctx.shadowColor = '#ffe66d'
  ctx.shadowBlur = 30
  ctx.fillStyle = '#ffe66d'
  ctx.fillRect(-15, -15, 30, 30)

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(-7, -7, 14, 14)
  ctx.restore()

  ctx.textAlign = 'center'

  ctx.shadowColor = '#54e38e'
  ctx.shadowBlur = 20
  ctx.fillStyle = '#54e38e'
  ctx.font = 'bold 38px monospace'
  ctx.fillText(isLast ? 'ALL SECTORS CLEARED' : 'MISSION COMPLETE', 450, 245)

  ctx.shadowBlur = 0
  ctx.fillStyle = '#b8c7d9'
  ctx.font = '15px monospace'
  ctx.fillText('LABORATORY // ' + level.sector + ' CLEARED', 450, 280)

  const epilogue = val(level.epilogue)
  if (epilogue) {
    ctx.fillStyle = '#ffe66d'
    ctx.font = '12px monospace'
    ctx.fillText(epilogue, 450, 302)
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = '16px monospace'
  ctx.fillText('TIME   ' + formatTime(elapsed), 450, 320)

  ctx.fillStyle = newRecord ? '#ffe66d' : '#b8c7d9'
  ctx.fillText(
    'BEST   ' + formatTime(best[levelIndex]) + (newRecord ? '   NEW RECORD!' : ''),
    450,
    345
  )

  let hintY = 400

  if (isLast) {
    ctx.fillStyle = '#ffffff'
    ctx.fillText('TOTAL  ' + formatTime(totalTime()), 450, 375)
    hintY = 425
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = '16px monospace'
  ctx.fillText(
    isLast ? 'PRESS ENTER TO PLAY AGAIN' : 'PRESS ENTER FOR NEXT SECTOR',
    450,
    hintY
  )

  ctx.fillStyle = '#7893a3'
  ctx.font = '12px monospace'
  ctx.fillText('PRESS R TO RETRY THIS SECTOR', 450, hintY + 28)

  ctx.textAlign = 'left'
}

function draw() {
  const current = worlds[world]

  ctx.drawImage(backdrops[world], 0, 0)

  // Red blocks in both worlds
  redBlocks.forEach(w => {
    ctx.fillStyle = '#8f2638'
    ctx.fillRect(w.x, w.y, w.w, w.h)
    ctx.strokeStyle = '#ff5268'
    ctx.lineWidth = 2
    ctx.strokeRect(w.x, w.y, w.w, w.h)
    ctx.fillStyle = 'rgba(255,120,135,0.35)'
    ctx.fillRect(w.x + 5, w.y + 5, w.w - 10, 5)
  })

  // Signal ambience once the Sector 02 station is online
  if (stationRestored) {
    const off = (Date.now() / 40) % 40

    ctx.save()
    ctx.beginPath()
    ctx.rect(30, 30, 840, 500)
    ctx.clip()
    ctx.fillStyle = 'rgba(84,227,142,0.05)'
    for (let y = -40 + off; y < 560; y += 40) {
      ctx.fillRect(30, y, 840, 6)
    }
    ctx.restore()
  }

  // Terminals
  terminals.forEach(t => {
    if (t.world !== world) return

    ctx.fillStyle = '#182b40'
    ctx.fillRect(t.x - 15, t.y - 18, 30, 36)

    ctx.strokeStyle = current.glow
    ctx.lineWidth = 2
    ctx.strokeRect(t.x - 15, t.y - 18, 30, 36)

    ctx.fillStyle = current.glow
    ctx.shadowColor = current.glow
    ctx.shadowBlur = 12
    ctx.fillRect(t.x - 10, t.y - 12, 20, 13)
    ctx.shadowBlur = 0

    // Pulsing "!" over the key data terminal until it has been read
    if (t.gives && !dataFound) {
      ctx.save()
      ctx.globalAlpha = 0.6 + Math.sin(Date.now() / 200) * 0.4
      ctx.fillStyle = '#ffe66d'
      ctx.font = 'bold 16px monospace'
      ctx.textAlign = 'center'
      ctx.fillText('!', t.x, t.y - 26)
      ctx.restore()
    }
  })

  // Sector 01 switch (only in its own world)
  if (switchPuzzle && world === switchPuzzle.world) {
    ctx.fillStyle = gateOpen ? '#54e38e' : '#e0a43c'
    ctx.fillRect(switchPuzzle.x - 12, switchPuzzle.y - 15, 24, 30)

    ctx.fillStyle = '#ffffff'
    ctx.font = '11px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(
      gateOpen ? 'ON' : 'SWITCH',
      switchPuzzle.x,
      switchPuzzle.y - 30
    )
    ctx.textAlign = 'left'
  }

  // Sector 02 control nodes and signal station
  if (level.quest) {
    level.quest.nodes.forEach((n, i) => {
      if (n.world === world) drawNode(n, i)
    })

    if (level.quest.station.world === world) {
      drawStation(level.quest.station)
    }
  }

  // Gate: blocks both worlds until it is opened
  if (!gateOpen) {
    ctx.fillStyle = '#e05b65'
    ctx.fillRect(puzzleGate.x, puzzleGate.y, puzzleGate.w, puzzleGate.h)

    ctx.fillStyle = '#ffffff'
    ctx.font = '11px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(level.gateLabel, puzzleGate.x + puzzleGate.w / 2, 235)
    ctx.textAlign = 'left'
  } else if (level.bridge && world === 1) {
    ctx.fillStyle = 'rgba(64,224,208,0.25)'
    ctx.fillRect(625, 265, 65, 30)

    ctx.strokeStyle = '#40e0d0'
    ctx.lineWidth = 3
    ctx.strokeRect(625, 265, 65, 30)
  }

  // Memory fragments
  ;(level.pickups || []).forEach((p, i) => {
    if (pickupsGot[i] || p.world !== world) return

    const pulse = 1 + Math.sin(Date.now() / 220 + i) * 0.15

    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(Math.PI / 4)
    ctx.scale(pulse, pulse)
    ctx.shadowColor = current.glow
    ctx.shadowBlur = 16
    ctx.fillStyle = current.glow
    ctx.fillRect(-7, -7, 14, 14)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-3, -3, 6, 6)
    ctx.restore()
  })

  // Energy core (only in its own world)
  if (!collected && world === core.world) {
    const pulse = 1 + Math.sin(Date.now() / 180) * 0.15

    ctx.save()
    ctx.translate(core.x, core.y)
    ctx.rotate(Math.PI / 4)
    ctx.scale(pulse, pulse)

    ctx.shadowColor = '#ffe66d'
    ctx.shadowBlur = 22
    ctx.fillStyle = '#ffe66d'
    ctx.fillRect(-10, -10, 20, 20)

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-5, -5, 10, 10)
    ctx.restore()
  }

  // Exit
  ctx.fillStyle = collected ? '#54e38e' : '#e05b65'
  ctx.fillRect(door.x, door.y, door.w, door.h)

  ctx.fillStyle = '#ffffff'
  ctx.font = '12px monospace'
  ctx.fillText(collected ? 'OPEN' : 'LOCKED', 790, 265)

  drawPlayer()

  if (!won && !dialogueOpen) drawPrompt(findInteractable())

  ctx.fillStyle = '#ffffff'
  ctx.font = '13px monospace'
  ctx.fillText('LABORATORY // ' + level.sector, 45, 65)
  ctx.fillText(current.name, 770, 65)

  if (blockedTimer > 0) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, blockedTimer / 20)
    ctx.textAlign = 'center'
    ctx.font = 'bold 13px monospace'
    ctx.shadowColor = '#ff5268'
    ctx.shadowBlur = 10
    ctx.fillStyle = '#ff5268'
    const tx = Math.max(110, Math.min(790, player.x))
    ctx.fillText('REALITY BLOCKED', tx, player.y - 42)
    ctx.restore()
  }

  if (shiftEffect > 0) {
    ctx.fillStyle = world === 0
      ? `rgba(64,224,208,${shiftEffect / 60})`
      : `rgba(180,70,255,${shiftEffect / 60})`

    ctx.fillRect(0, 0, 900, 560)

    for (let i = 0; i < 8; i++) {
      const y = Math.random() * 560
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.fillRect(0, y, 900, 2)
    }
  }

  if (won) drawWinScreen()
}

/* ------------------------------------------------------------------ */
/*  LOOP                                                               */
/* ------------------------------------------------------------------ */

let lastTime = performance.now()

function gameLoop(now) {
  const dt = Math.min(100, now - lastTime)
  lastTime = now

  update(dt)
  draw()
  updateTimerHUD()

  requestAnimationFrame(gameLoop)
}

loadLevel(0)
requestAnimationFrame(gameLoop)
