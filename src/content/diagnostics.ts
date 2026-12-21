const MAX_DIAGNOSTIC_LOGS = 500;
export const diagnosticLogs: string[] = [];

export function addDiagnosticLog(msg: string) {
  const time = new Date().toTimeString().split(' ')[0];
  const formatted = `[${time}] ${msg}`;
  diagnosticLogs.push(formatted);
  if (diagnosticLogs.length > MAX_DIAGNOSTIC_LOGS) {
    diagnosticLogs.shift();
  }
  const content = document.querySelector('.aegis-diagnostic-logs-content');
  if (content) {
    content.textContent += `${formatted}\n`;
    content.scrollTop = content.scrollHeight;
  }
}

let diagnosticListenerBound = false;

/** Receive diagnostic logs from the main-world context. */
export function initDiagnosticListener() {
  if (diagnosticListenerBound) return;
  diagnosticListenerBound = true;
  document.addEventListener('aegis-diagnostic-log', (e: any) => {
    if (e.detail) {
      addDiagnosticLog(e.detail);
    }
  });
}
