/**
 * Project: Bloomorrow
 * File: server/public/js/data/database-source.js
 * Purpose: Data source 1: the SQLite database, through the Node server.
 *
 * Socket.IO pushes live state (also when the ESP32 dock reports a change);
 * everything else is a small HTTP request.
 */
export function createDatabaseSource({ userId, onState, onConnection }) {
  // Subscribe to server state and connectivity updates before making HTTP requests.
  import('/socket.io/socket.io.esm.min.js').then(({ io }) => {
    const socket = io({ query: { u: userId } });
    socket.on('state', (s) => (s ? onState(s) : console.warn(`No user ${userId} in the database. Run "npm run reset-sample-data" first.`)));
    socket.on('connect', () => onConnection(true));
    socket.on('disconnect', () => onConnection(false));
  }).catch(() => {
    onConnection(false);
    console.warn('No Bloomorrow server here. Run "npm start", or add ?data=mock to the address.');
  });

  // Share one JSON request helper across all database-backed operations.
  async function request(path, { method = 'GET', body, timeoutMs = 8000 } = {}) {
    const r = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || r.statusText);
    return data;
  }
  const post = (path, body = {}, timeoutMs) => request(path, { method: 'POST', body: { u: userId, ...body }, timeoutMs });

  // Expose the same operations as the mock source to the browser screens.
  return {
    getPlants: () => request(`/api/plants?u=${userId}`),
    listNights: () => request(`/api/nights?u=${userId}`),
    getNight: (date) => request(`/api/nights/${encodeURIComponent(date)}?u=${userId}`),
    saveSettings: (patch) => request(`/api/users/${userId}`, { method: 'PATCH', body: patch }),
    chooseItem: (item) => post('/api/shop', { item }),
    startNap: (minutes) => post('/api/nap', { minutes }),
    endNap: () => post('/api/nap', { end: true }),
    saveSetup: (patch) => post('/api/setup', patch),
    answerMorning: (night, answers) => post('/api/morning-answers', { night, answers }),
    useGrandmaDay: () => post('/api/grandma-day'),
    askGrandma: async (context) => {
      const { line } = await post('/api/grandma', context, 9000);
      if (!line) throw new Error('no generated line');
      return line;
    },
    getAdvice: async (night) => (await post('/api/advice', { night }, 12000)).line,
    reportNfcVisit: () => post('/api/nfc'),
    setDock: (docked) => post('/api/console/dock', { docked }),
    moveClock: (change) => post('/api/console/clock', change),
    resetTonight: () => post('/api/console/reset-tonight'),
  };
}
