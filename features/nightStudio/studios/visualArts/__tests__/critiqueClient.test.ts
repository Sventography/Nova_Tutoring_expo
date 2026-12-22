import { critiqueMentorLabel, nightStudioCritiqueBackendUrl, requestStudioCritique } from "../critiqueClient";

describe("Wave 2 critique client", () => {
  it("falls back to local mentor feedback when offline or unauthenticated", async () => {
    const offline = await requestStudioCritique({
      prompt: "Critique this study in five short sentences about color and light.",
      localBody: "Keep the highlight small.",
      online: false,
      accessToken: "token",
      backendUrl: "https://example.test",
    });
    expect(offline.source).toBe("local");
    expect(critiqueMentorLabel(offline.source)).toBe("Your art mentor:");

    const unauth = await requestStudioCritique({
      prompt: "Critique this study in five short sentences about color and light.",
      localBody: "Keep the highlight small.",
      fetchImpl: (async () => {
        throw new Error("should not fetch");
      }) as typeof fetch,
    });
    expect(unauth.source).toBe("local");
  });

  it("labels AI feedback only after a real Ask response and never sends a photo payload", async () => {
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      expect(body.question).toMatch(/Critique/);
      expect(JSON.stringify(body)).not.toMatch(/photo|image|base64|blob:/i);
      return {
        ok: true,
        json: async () => ({ answer: "The focal point is clear and the shadow side still holds a quiet reflected light." }),
      };
    }) as typeof fetch;
    const ai = await requestStudioCritique({
      prompt: "Critique this study in five short sentences about color and light.",
      localBody: "Keep the highlight small.",
      accessToken: "signed-in-token",
      backendUrl: "https://example.test",
      fetchImpl,
    });
    expect(ai.source).toBe("ai");
    expect(critiqueMentorLabel(ai.source)).toBe("Mentor + Ask:");
    expect(nightStudioCritiqueBackendUrl({ EXPO_PUBLIC_BACKEND_URL: "https://backend.example/" })).toBe("https://backend.example");
    const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../critiqueClient.ts"), "utf8");
    expect(source).toContain("process.env.EXPO_PUBLIC_BACKEND_URL");
    expect(source).not.toContain("env.EXPO_PUBLIC_BACKEND_URL ||");
  });
});
