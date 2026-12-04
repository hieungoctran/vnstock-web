export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.AUTO_SCAN === "1") {
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  }
  if (process.env.TELEGRAM_BOT_TOKEN) {
    const { startBot } = await import("./lib/telegram");
    startBot();
  }
}
