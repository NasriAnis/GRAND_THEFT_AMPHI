import { audio } from './audio';
import { input, isTouch } from './input';
import { save } from './save';
import { key, ui } from './ui';

/** where the player is when they ask */
export type Place = 'start' | 'car' | 'gym' | 'room' | 'exam';
interface Ask { at: Place; /** phone questions left in this exam */ left?: number; /** in the pause menu: nothing to pause */ menu?: boolean; /** set the GPS. missing where there is no GPS */ way?: (id: string) => void; /** phones have no Esc key */ pause?: () => void; exam: string }
/** a key on a computer, the name of the button on a phone */
const k = (code: string, touch: string) => (isTouch ? `<kbd>${touch}</kbd>` : code.split(' ').map(key).join('')), ol = (l: string[]) => `<ol>${l.map((s) => `<li>${s}</li>`).join('')}</ol>`, tb = (l: [string, string][]) => `<div class="gt">${l.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')}</div>`;
type Page = { id: string; t: string; b: (a: Ask, go: (id: string, t: string) => string) => string };
const PAGES: Page[] = [
  { id: 'start', t: 'Start here', b: (a, go) => `<p>Pass four exams. You need 10/20 each time. You know nothing, so you cheat.</p>${ol([
    `Walk with ${isTouch ? 'your left thumb and look with your right thumb' : `${k('KeyW KeyA KeyS KeyD', '')} and look with the mouse`}. Hold ${k('ShiftLeft', 'Run')} to run.`,
    `To talk or buy, go close and press ${k('KeyE', 'Use')}. To enter a building, just walk through its open door. Walk out the same way.`,
    `Buy some gear, or go with only your phone. ${go('repro', 'Mourad sells antisèches')}`,
    `Open your bag with ${k('KeyB', 'Bag')} to see what you have and what is missing.`,
    `Go to the red marker 📝 and enter the amphi. ${go(a.exam, 'Go to my exam')}`,
    'Pick a seat, cheat, write your answers, hand in your copy.'])}<p>The list at the top of the screen always shows what to do next.</p>` },
  { id: 'map', t: 'Map and GPS', b: (_, go) => `${ol([
    `Press ${k('KeyM', 'Map')} to open the big map.`, `${isTouch ? 'Tap' : 'Click'} any icon on it.`, 'Choose <b>Follow the GPS</b> (free) or the <b>taxi</b> (30 DA, you arrive now).', 'Follow the purple line on the small map.'])}
    <p>On the small map: blue dots are doors you can walk through (they lock during a chase), white papers are polycopiés to collect. Every 4 of them remove one wrong answer in the exam.</p>
    ${tb([['📄 Mourad', `antisèche, ink, paper balls ${go('repro', 'Show me')}`], ['🎧 Walid', `phone data, earpiece, smartwatch ${go('walid', 'Show me')}`], ['🛒 Superette', `snacks and school supplies ${go('shop', 'Show me')}`], ['☕ Buvette', `coffee, food, delivery job ${go('buv', 'Show me')}`], ['🎓 Amina', `best student. Sits next to you for 2 coffees ${go('amina', 'Show me')}`], ['📝 Red marker', `your next exam ${go(_.exam, 'Show me')}`]])}` },
  { id: 'gates', t: 'Gates and agents', b: (_, go) => `<p>A wall closes the whole campus. There are four gates, and agents check everybody who comes in. Going out is free.</p>${ol([
    'Go to the yellow line in front of the gate, on foot or by car.', `Press ${k('KeyE', 'Use')} and show your <b>student card</b>. You have <b>${save.card ? 'your card' : 'no card'}</b> now.`, 'Without a card: tell a story, offer a coffee, or try another gate.'])}
    <p><b>Or run past them.</b> They chase you, but below four stars they get tired after about 10 seconds. Hide until the stars are gone. In a car, a fast one breaks the barrier. That is two stars.</p><p>If they catch you, they keep your card. A new one costs 200 DA. ${go('scol', 'Scolarité')}</p>
    ${tb([['🛂 Main gate', `tram side ${go('gate-tram', 'Show me')}`], ['🛂 North gate', `only on foot ${go('gate-north', 'Show me')}`], ['🛂 Bab Ezzouar gate', go('gate-east', 'Show me')], ['🛂 South gate', go('gate-sud', 'Show me')]])}` },
  { id: 'police', t: 'Escape security', b: () => `<p>Pushing, stealing cars and hitting people give you stars. More stars, better agents.</p>${tb([
    ['★', 'two agents. Run and turn a corner'], ['★★', 'three agents, a bit faster'], ['★★★', 'five agents and a car. They dive at you'], ['★★★★', 'seven agents, two cars. They cut you off, and students tell them where you are'], ['★★★★★', 'nine agents, three cars and a drone. Almost nobody escapes']])}${ol([
    '<b>Hide.</b> When nobody sees you, a red circle on the small map shows where they search. Get out of it and wait.', `When an agent dives, ${isTouch ? 'tap <kbd>Jump</kbd>' : `press ${key('Space')}`} or turn. He falls, you run.`, `A push (${k('Mouse0', 'Push')}) puts an agent on the ground, but it costs one more star.`, 'The drone cannot see you under a roof, and it kills the battery of your own drone.', 'At four and five stars, take a fast car. If you stop, they have you.'])}` },
  { id: 'phone', t: 'Cheat with the phone', b: (a, go) => `<p><b>The phone is already in your pocket.</b> It needs data: one pack answers 3 questions. You have <b>${a.left ?? save.data * 3}</b> left. ${go('walid', 'Buy data from Walid, 100 DA')}</p>${ol([
    isTouch ? 'In the exam, tap <b>Phone</b> in the list of tools.' : `In the exam, press ${key('Digit1')} to choose the phone.`,
    `Choose the question: ${isTouch ? 'tap its number on your sheet' : `${key('KeyA')} ${key('KeyD')}`}.`,
    `Hold ${k('Mouse2', 'Glance')} to check with your eyes only. Wait until nobody looks at you.`,
    `<b>Hold ${k('Mouse0', 'CHEAT')}</b> for about 5 seconds. If the professor turns, let go! You continue later from the same point.`,
    'The answer appears on the screen and is selected on your sheet.',
    isTouch ? 'Put the phone away, then tap <kbd>Write</kbd>.' : `Let go, then press ${key('KeyF')} to write it.`])}
    <p>If it vibrates, press ${k('Digit1', 'MUTE')} fast. The phone is sometimes wrong, and it is very slow in the last exam, because of the jammer.</p>
    <p><b>Photo</b> ${isTouch ? '' : key('Digit2')} uses the same data. Aim at a sheet, hold ${k('Mouse0', 'CHEAT')} until the circle is full, then let go. A picture of <b>your own sheet</b> can bring up to 3 answers for the price of one.</p>` },
  { id: 'tools', t: 'Other ways to cheat', b: (_, go) => `<p>${isTouch ? 'Tap a tool' : `Choose with ${key('Digit1')} to ${key('Digit9')}`}, then hold ${k('Mouse0', 'CHEAT')}. Change often: professors learn your habits.</p>${tb([
    ['👈 👉 Neighbours', 'free. Read who they are before you sit. If you look too long, they hide their sheet'], ['👆 Over the shoulder', 'free. You need somebody in front of you'],
    ['📄 Antisèche', `always right, but not for every chapter. 150 DA ${go('repro', 'Mourad')}`], ['✋ Ink on hand', `2 answers. 60 DA ${go('repro', 'Mourad')}`], ['🎧 Earpiece', `slow but quiet. 900 DA ${go('walid', 'Walid')}`], ['⌚ Smartwatch', `removes 2 wrong answers. 700 DA ${go('walid', 'Walid')}`]])}
    <p><b>Tricks:</b> press ${k('KeyE', 'Tricks')} to sneeze, faint, make a phone ring… Side quests give you more. ${k('KeyG', 'Throw')} throws a paper ball to distract them. ${k('KeyX', 'Swap')} held down swaps your sheet with a neighbour.</p>` },
  { id: 'safe', t: 'Don’t get caught', b: () => `${ol([
    '<b>Choose a hidden seat.</b> Aim at a free seat to see its exposure. Low is good.', '<b>Keep your head down.</b> Turning your head gets you noticed.',
    `Hold ${k('Mouse2', 'Glance')} to look around with only your eyes.`, 'Watch the bar at the top. When it is full, you are caught.',
    `When a professor stares, let go of everything and hold ${k('Space', 'Act cool')} to look innocent.`, `When a gadget makes a noise, tap ${k('Space', 'COUGH!')} at the right moment to cover it.`, 'When the professor gives an order, obey it at once.'])}
    <p>If you are caught, you can try an excuse. You have two tries, and only one can work. If it fails you get a warning: the third one expels you in Algorithmique and Analyse, the second one in the last two exams.</p>` },
  { id: 'money', t: 'Money and shops', b: (_, go) => `<p>You have <b>${save.money} DA</b>. Ways to get more:</p>${tb([
    ['Deliver food', `about 600 DA, the easiest job ${go('buv', 'Buvette')}`], ['Race', `700 DA, bring a vehicle ${go('race', 'Start line')}`], ['Pictures', `100 DA for each new landmark. ${k('KeyC', 'Camera')} takes out the phone, ${k('Mouse0', 'Snap')} takes the picture`], ['Drift', 'every good drift pays'], ['Kridi', `500 DA of credit from Ammi Rabah ${go('shop', 'Superette')}`], ['Steal', `inside buildings, hold ${k('KeyE', 'Use')} when nobody is looking`]])}
    <p>The superette sells school supplies that help you in the next exam. Everything you buy goes in your bag: ${k('KeyB', 'Bag')} opens it. ${isTouch ? 'Tap' : 'Click'} some food there to eat it${isTouch ? '' : `, or press ${key('KeyV')} to eat the first thing you find`}.</p>` },
  { id: 'cars', t: 'Cars and drift', b: () => `${ol([
    `Go next to any vehicle and press ${k('KeyF', 'Drive')}. The same ${isTouch ? 'place has <kbd>Exit</kbd> to get out' : 'key gets you out'}.`, `Drive with ${isTouch ? 'your left thumb' : k('KeyW KeyA KeyS KeyD', '')}.`,
    `<b>To drift:</b> go fast, turn, and press ${k('Space', 'Drift')}. Then keep accelerating and steer.`, 'Drive straight to finish the drift and get paid. If you touch a wall, a light pole or a round seat, you lose the points.'])}
    <p>${k('KeyR', 'Radio')} radio, ${k('KeyH', 'Horn')} horn. The fast cars are parked together close to the start.</p><p>If you hit people or steal a car in front of them, security chases you. Read <b>Escape security</b>.</p>` },
  { id: 'cup', t: 'Races and games', b: (_, go) => `<p>The <b>Bab Ezzouar Cup</b> is 3, 5 or 7 rounds, alone against the computer or with your friends. Points in every round, and the last one counts double. ${go('cup', 'Tonton Micro')}</p><p>Start it here, or from the menu: <b>Races and games</b>. In a room, all your friends receive the invitation.</p>${tb([
    ['🏎️ Car race', 'same car for everybody. Follow the arrows: green is fast, red is a sharp corner'], ['🚁 Drone race', `fly through every ring. ${k('Space', 'Up')} up, ${k('KeyQ', 'Down')} down. Clean rings make you faster`], ['💨 Drift battle', '75 seconds. Double points in the golden circle, nothing outside the arena'], ['🍲 Couscous war', 'touch the car with the plate to steal it. Keep it 30 seconds in total to win']])}${ol([
    `Drive into the yellow boxes, then use the item: ${k('KeyE', 'Item')}. The last ones get the best items.`, 'Start to accelerate just before GO: perfect start. Too early: the engine floods.', 'Stay right behind a rival: you go faster.', `Stuck? ${k('KeyF', 'Reset')} puts you back on the track.`])}<p>The first three win money. Better rivals and more rounds pay more. You leave the Cup from the menu.</p>` },
  { id: 'fun', t: 'Activities', b: (_, go) => tb([
    ['📜 Side quests', `${k('KeyJ', 'Quests')} shows them all. Most rewards are new exam tricks`], ['💪 Calisthenics', `go to a bar and press ${k('KeyE', 'Use')}. Hold ${k('Space', 'the rep button')} for a rep ${go('gym', 'Show me')}`], ['⚡ CELEC club', `Zaki teaches you Arduino. Finish his lessons and he gives you a drone ${go('celec', 'Show me')}`],
    ['🛸 Drone', save.drone ? `${k('KeyG', 'Drone')} to take off and land. ${k('Space', 'Up')} up, ${k('KeyQ', 'Down')} down` : 'finish Zaki’s lessons first'], ['🕺 Dance', `${k('KeyT', 'Dance')}. ${k('KeyH', 'Noise')} makes a stupid noise`]]) },
  { id: 'mates', t: 'Play with friends', b: () => `${ol([`Open the menu${isTouch ? '' : ` with ${key('Escape')}`} and choose <b>Play with friends</b>.`, 'Create a room and send the link.', 'Your friend opens the link and joins. Keep your page open.', `At the amphi door, choose <b>Enter with</b> to take the exam together.`])}<p>When security chases a friend, you see their stars next to their name, and the agents, cars and drone around them. They only chase your friend, not you.</p>
    <p>${k('KeyN', 'Chat')} opens the chat. In the exam, ${k('KeyN', 'Whisper')} whispers the answer you wrote. ${k('KeyF', 'Drive')} next to a friend’s car gets you a ride.</p>` },
  { id: 'keys', t: isTouch ? 'All buttons' : 'All keys', b: () => (isTouch ? '<p>Every action has a button on the right of the screen. They change with what you are doing: walking, driving, flying, training or sitting an exam.</p><p>Left thumb: move. Right thumb: look. Hold the phone sideways.</p>' : `<div class="kk"><div><h3>Campus</h3>${keys([['KeyW KeyA KeyS KeyD', 'move'], ['ShiftLeft', 'run'], ['Space', 'jump'], ['KeyE', 'talk, buy, enter'], ['KeyF', 'vehicle'], ['Mouse0', 'push'], ['KeyM', 'map and taxi'], ['KeyJ', 'side quests'], ['KeyB', 'your bag'], ['KeyV', 'eat'], ['KeyC', 'camera'], ['KeyX', 'selfie, with the camera'], ['KeyT', 'dance'], ['KeyH', 'noise, horn'], ['KeyR', 'radio'], ['KeyG', 'drone'], ['KeyN', 'chat'], ['Escape', 'menu']])}</div><div><h3>Exam</h3>${keys([['Digit1 Digit9', 'from 1 to 9: choose a tool'], ['Mouse0', 'hold: cheat'], ['Mouse2', 'hold: glance'], ['Space', 'look innocent, cough'], ['KeyA KeyD', 'question'], ['KeyW KeyS', 'answer'], ['KeyF', 'write it'], ['KeyE', 'tricks'], ['KeyG', 'paper ball'], ['KeyH', 'ask the professor'], ['KeyX', 'hold: swap sheets'], ['KeyT', 'toilet'], ['KeyB', 'denounce'], ['KeyR', 'robot'], ['KeyN', 'whisper to friends'], ['KeyP', 'hand in']])}</div></div>`) },
];
function keys(l: [string, string][]) { return `<div class="keys">${l.map(([c, d]) => `<span>${c.split(' ').map(key).join('')}</span><span>${d}</span>`).join('')}</div>`; }
const FIRST: Record<Place, string> = { start: 'start', car: 'cars', gym: 'fun', room: 'money', exam: 'phone' };
let shut: (() => void) | null = null, seen = '';
/** the guide. it stops the game while it is open, and opens on the page that fits where you are */
export function help(a: Ask) {
  if (shut) return; const el = document.createElement('div'); el.id = 'guide'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'How to play'); if (!a.menu) { ui.busy = true; input.unlock(); ui.prompt(''); audio.ui(); }
  // coming back to the same place opens the page you were reading
  const mark = a.at + ':'; let on = seen.startsWith(mark) ? seen.slice(mark.length) : FIRST[a.at]; const go = (id: string, t: string) => (a.way ? `<button class="way" data-w="${id}">${t} ➜</button>` : '');
  el.innerHTML = `<div class="gd"><header><h2>How to play</h2>${a.pause ? '<button data-c="pause">Menu</button>' : ''}<button data-c="x">Close${isTouch ? '' : ` ${key('KeyI')}`}</button></header><nav>${PAGES.map((p) => `<button data-t="${p.id}">${p.t}</button>`).join('')}</nav><section></section></div>`;
  const show = () => { const p = PAGES.find((q) => q.id === on)!; seen = mark + on; el.querySelector('section')!.innerHTML = `<h3>${p.t}</h3>${p.b(a, go)}`; el.querySelector('section')!.scrollTop = 0; for (const b of el.querySelectorAll<HTMLElement>('nav button')) { b.classList.toggle('on', b.dataset.t === on); if (b.dataset.t === on) b.scrollIntoView({ block: 'nearest', inline: 'center' }); } };
  const close = () => { shut = null; removeEventListener('keydown', press); el.remove(); if (!a.menu) { ui.busy = false; input.end(); input.clear(); input.lock(); } };
  const press = (e: KeyboardEvent) => { if (e.code === 'KeyI' || e.code === 'Escape') { e.preventDefault(); close(); return; } const d = ['ArrowDown', 'ArrowRight'].includes(e.code) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(e.code) ? -1 : 0; if (d) { e.preventDefault(); on = PAGES[(PAGES.findIndex((p) => p.id === on) + d + PAGES.length) % PAGES.length].id; show(); } };
  el.onclick = (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === el) close(); return; } audio.ui(); if (b.dataset.t) { on = b.dataset.t; show(); } else if (b.dataset.w) { close(); a.way!(b.dataset.w); } else { close(); if (b.dataset.c === 'pause') a.pause!(); } };
  document.body.append(el); addEventListener('keydown', press); show(); shut = close; (el.querySelector('nav .on') as HTMLElement).focus({ preventScroll: true });
}
