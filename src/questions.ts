/** first option is always the correct one; options are shuffled at runtime */
export interface Q { q: string; o: [string, string, string, string] }
export interface ExamDef { id: string; name: string; sub: string; amphi: string; n: number; time: number; reward: number; diff: number; jam?: boolean; brief: string; profs: ProfDef[]; bank: Q[] }
export interface ProfDef { name: string; kind: 'sleeper' | 'walker' | 'hawk'; look: number; line: string[] }
const algo: Q[] = [
  { q: 'Worst-case complexity of binary search in a sorted array?', o: ['O(log n)', 'O(n)', 'O(n log n)', 'O(1)'] }, { q: 'Which data structure is LIFO?', o: ['Stack (pile)', 'Queue (file)', 'Heap', 'Linked list'] },
  { q: 'Worst-case complexity of quicksort?', o: ['O(n²)', 'O(n log n)', 'O(n)', 'O(2ⁿ)'] }, { q: 'Edges in a tree with n nodes?', o: ['n − 1', 'n', 'n + 1', '2n'] },
  { q: 'In-order traversal of a binary search tree gives…', o: ['Values in sorted order', 'Values in reverse order', 'The leaves first', 'A random order'] }, { q: 'What does a recursive function need to stop?', o: ['A base case', 'A global variable', 'A for loop', 'A pointer'] },
  { q: 'In C, arr[3] is equivalent to…', o: ['*(arr + 3)', '&arr + 3', '*arr + 3', 'arr * 3'] }, { q: 'BFS (parcours en largeur) uses which structure?', o: ['A queue', 'A stack', 'A hash table', 'A matrix only'] },
  { q: 'Merge sort worst case?', o: ['O(n log n)', 'O(n²)', 'O(n)', 'O(log n)'] }, { q: 'Average lookup in a good hash table?', o: ['O(1)', 'O(n)', 'O(log n)', 'O(n²)'] },
  { q: 'In C, what must follow a successful malloc() eventually?', o: ['free()', 'delete', 'close()', 'return'] }, { q: 'Max nodes in a binary tree of height h (root at height 0)?', o: ['2^(h+1) − 1', '2h', 'h²', '2^h'] },
];
const analyse: Q[] = [
  { q: 'Derivative of ln(x)?', o: ['1/x', 'x', 'eˣ', '−1/x²'] }, { q: 'lim sin(x)/x as x → 0?', o: ['1', '0', '∞', 'Does not exist'] }, { q: '∫ 1/(1+x²) dx = ?', o: ['arctan(x) + C', 'ln(1+x²) + C', 'arcsin(x) + C', '−1/(1+x) + C'] },
  { q: 'Σ 1/n² (n ≥ 1) equals…', o: ['π²/6', 'π/4', 'e', '+∞'] }, { q: 'The harmonic series Σ 1/n…', o: ['Diverges', 'Converges to 1', 'Converges to ln 2', 'Converges to e'] }, { q: 'Solutions of y′ = y?', o: ['C·eˣ', 'x² + C', 'ln(x) + C', 'C·sin(x)'] },
  { q: 'det(AB) = ?', o: ['det(A)·det(B)', 'det(A) + det(B)', 'det(A) − det(B)', 'det(A + B)'] }, { q: 'Taylor series of eˣ at 0 starts with…', o: ['1 + x + x²/2', 'x − x³/6', '1 − x²/2', '1 + x + x²'] }, { q: 'A square matrix is invertible iff…', o: ['det ≠ 0', 'det = 1', 'its trace ≠ 0', 'it is symmetric'] },
  { q: 'Derivative of f(g(x))?', o: ["f′(g(x))·g′(x)", "f′(x)·g′(x)", "f(g′(x))", "f′(g′(x))"] }, { q: '∫₀^π sin(x) dx = ?', o: ['2', '0', '1', 'π'] }, { q: 'Rolle’s theorem requires f(a) = f(b) and concludes…', o: ["f′(c) = 0 for some c", 'f(c) = 0 for some c', 'f is constant', "f″(c) = 0 for some c"] },
];
const phys: Q[] = [
  { q: 'Newton’s second law?', o: ['ΣF = m·a', 'E = m·c²', 'P = U·I', 'F = k·x²'] }, { q: 'SI unit of electric capacitance?', o: ['Farad', 'Henry', 'Ohm', 'Tesla'] }, { q: 'Two 10 Ω resistors in parallel give…', o: ['5 Ω', '20 Ω', '10 Ω', '100 Ω'] },
  { q: 'pH of a neutral solution at 25 °C?', o: ['7', '0', '14', '1'] }, { q: 'Free fall from rest: distance after time t?', o: ['½·g·t²', 'g·t', 'g·t²', '½·g·t'] }, { q: 'Gauss’s law relates electric flux to…', o: ['Enclosed charge', 'Magnetic field', 'Current only', 'Temperature'] },
  { q: 'Electrons on a full n = 2 shell?', o: ['8', '2', '18', '6'] }, { q: 'Ideal gas law?', o: ['PV = nRT', 'P = ρgh', 'V = RI', 'PV² = nR'] }, { q: 'Kinetic energy when speed doubles?', o: ['× 4', '× 2', '× 8', 'Unchanged'] },
  { q: 'Bond formed by sharing electrons?', o: ['Covalent', 'Ionic', 'Hydrogen', 'Metallic'] }, { q: 'Speed of light in vacuum ≈', o: ['3·10⁸ m/s', '3·10⁶ m/s', '340 m/s', '3·10¹⁰ m/s'] }, { q: 'Entropy of an isolated system…', o: ['Never decreases', 'Always decreases', 'Is always zero', 'Oscillates'] },
];
const final: Q[] = [
  { q: 'Which architect designed the USTHB campus?', o: ['Oscar Niemeyer', 'Le Corbusier', 'Fernand Pouillon', 'Zaha Hadid'] }, { q: 'In what year was USTHB inaugurated?', o: ['1974', '1962', '1988', '2001'] }, { q: 'USTHB is located in…', o: ['Bab Ezzouar', 'Hydra', 'Blida', 'Tipaza'] },
  { q: 'How many bits in an IPv4 address?', o: ['32', '64', '128', '16'] }, { q: 'Which OSI layer handles routing?', o: ['Network', 'Transport', 'Data link', 'Session'] }, { q: '1011 in binary equals…', o: ['11', '13', '9', '15'] },
  { q: 'A deadlock needs, among others…', o: ['Circular wait', 'A single process', 'Paging', 'A fast CPU'] }, { q: 'SQL clause that filters groups?', o: ['HAVING', 'WHERE', 'ORDER BY', 'DISTINCT'] }, { q: 'Default port of HTTPS?', o: ['443', '80', '22', '8080'] },
  { q: 'Hexadecimal FF in decimal?', o: ['255', '256', '15', '127'] }, { q: 'Fastest memory in a computer?', o: ['CPU registers', 'L2 cache', 'RAM', 'SSD'] }, { q: 'TCP connection opens with…', o: ['A 3-way handshake', 'A single ACK', 'A DNS query', 'A FIN packet'] }, { q: 'NOT (A AND B) equals…', o: ['NOT A OR NOT B', 'NOT A AND NOT B', 'A OR B', 'A XOR B'] },
];
export const EXAMS: ExamDef[] = [
  { id: 'algo', name: 'ALGORITHMIQUE', sub: 'Contrôle continu', amphi: 'C', n: 6, time: 180, reward: 800, diff: 0.75, brief: 'One old professor who loves his newspaper. Perfect to learn the craft.', bank: algo, profs: [{ name: 'M. Hadj-Kaddour', kind: 'sleeper', look: 0, line: ['Silence… I am reading.', 'In my time we had no phones.'] }] },
  { id: 'analyse', name: 'ANALYSE 2', sub: 'EMD', amphi: 'K', n: 7, time: 200, reward: 1400, diff: 1.1, brief: 'He never sits down. He never blinks. He walks. And walks.', bank: analyse, profs: [{ name: 'M. Ziani', kind: 'walker', look: 1, line: ['Epsilon more noise and you are all out.', 'I can hear you thinking of cheating.'] }] },
  { id: 'phys', name: 'PHYSIQUE-CHIMIE', sub: 'EMD', amphi: 'S', n: 8, time: 220, reward: 2200, diff: 1.25, brief: 'Two invigilators who cover each other’s blind spots. Use distractions.', bank: phys, profs: [{ name: 'Mme Belkacem', kind: 'hawk', look: 2, line: ['Eyes on your OWN sheet.', 'I see everything, mes enfants.'] }, { name: 'The PhD student', kind: 'sleeper', look: 3, line: ['Just finish so I can go home…', 'Please don’t make me fill in a report.'] }] },
  { id: 'final', name: 'LE RATTRAPAGE', sub: 'Last chance exam', amphi: 'X', n: 9, time: 250, reward: 5000, diff: 1.45, jam: true, brief: 'Amphi X. The Dean himself, his assistant, and a phone jammer. Legends were expelled here.', bank: final, profs: [{ name: 'The Dean', kind: 'hawk', look: 4, line: ['Welcome to the rattrapage. Nobody leaves happy.', 'The disciplinary council meets on Thursday.'] }, { name: 'M. Ziani', kind: 'walker', look: 1, line: ['We meet again.', 'Every seat has been studied. Topologically.'] }] },
];
