import { beforeAll, describe, expect, it, vi } from "vitest";

/** Storage is read once when the API starts, so this file starts one that has some. */
beforeAll(() => {
  for (const key of ["REGION", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"]) {
    vi.stubEnv(`S3_${key}`, "test");
  }
  vi.stubEnv("S3_ENDPOINT", "https://storage.example.com");
  vi.resetModules();
  return () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  };
});

async function setUp(recordCalls: boolean, answer = () => Response.json({})) {
  const started: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    started.push(new URL(input instanceof Request ? input.url : input).pathname);
    return answer();
  });
  const { AGENT_API_KEY, makeOpenBusiness, sendAsAgent } =
    await import("./helpers/calls.ts");
  const { rowsOf } = await import("./helpers/factories.ts");
  const { number } = await makeOpenBusiness({ recordCalls });
  const callId = crypto.randomUUID();
  const open = async () =>
    (
      await sendAsAgent(AGENT_API_KEY, "POST", "/calls", {
        callId,
        roomName: "room-1",
        dialledNumber: number,
        callerPhone: null,
      })
    ).json() as Promise<{ greeting: string }>;
  const keyOfCall = async () => {
    const [row] = await rowsOf.calls();
    return row?.recordingKey;
  };
  return { callId, started, open, keyOfCall };
}

describe("recording a call", () => {
  it("starts once, says so in the greeting, and keeps where the audio is", async () => {
    const { callId, started, open, keyOfCall } = await setUp(true);

    expect((await open()).greeting).toContain("this call is recorded");
    // The agent asks again when the first answer is lost.
    await open();

    await expect.poll(keyOfCall).toBe(`recordings/${callId}.ogg`);
    expect(started).toEqual(["/twirp/livekit.Egress/StartRoomCompositeEgress"]);
  });

  it("does not happen, and is not claimed, when the owner has turned it off", async () => {
    const { started, open } = await setUp(false);
    expect((await open()).greeting).not.toContain("recorded");
    expect(started).toEqual([]);
  });

  it("offers no audio when LiveKit could not start it, and the call goes on", async () => {
    const { started, open, keyOfCall } = await setUp(true, () =>
      Response.json({ msg: "down" }, { status: 503 }),
    );
    expect((await open()).greeting).toBeTruthy();
    await expect.poll(() => started.length).toBeGreaterThan(0);
    expect(await keyOfCall()).toBeNull();
  });
});
