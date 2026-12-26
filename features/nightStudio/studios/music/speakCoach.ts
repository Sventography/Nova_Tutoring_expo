let generation = 0;

export async function speakCoachLine(text: string, enabled: boolean): Promise<boolean> {
  if (!enabled || !text.trim()) return false;
  const token = ++generation;
  try {
    const Speech = await import("expo-speech");
    if (token !== generation) return false;
    await Speech.stop();
    if (token !== generation) return false;
    Speech.speak(text, { rate: 0.96, pitch: 1.0 });
    return true;
  } catch {
    return false;
  }
}

export function stopCoachSpeech(): void {
  generation++;
  void import("expo-speech")
    .then((Speech) => Speech.stop())
    .catch(() => {});
}
