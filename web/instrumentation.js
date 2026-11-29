export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { dispatch } = await import("./lib/core.mjs");
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        await dispatch();
      } catch {
      } finally {
        running = false;
      }
    };
    setInterval(tick, 3000).unref();
  }
}
