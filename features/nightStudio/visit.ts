/** Keep the workspace open when Night Studio remounts after Guitar, Singing, or Journal. */

let resumeWorkspace = false;

export function markResumeWorkspace() {
  resumeWorkspace = true;
}

export function consumeResumeWorkspace() {
  const next = resumeWorkspace;
  resumeWorkspace = false;
  return next;
}

export function peekResumeWorkspace() {
  return resumeWorkspace;
}
