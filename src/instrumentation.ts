export async function register() {
  // Only the long-running production Node server runs the daily scheduler, so
  // `next dev` and the build never post to the team chat.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { startChatScheduler } = await import("@/lib/chat-scheduler");
    startChatScheduler();

    // Planned / open visits not done by midnight close as "skipped".
    const { startVisitAutoClose } = await import("@/lib/visit-auto-close");
    startVisitAutoClose();

    // Load the BHMS doctor list into the database when a deploy brings a new
    // one. In the background: the server starts serving straight away.
    const { syncHomoeopathyRegister } = await import("@/lib/homoeopathy-register-sync");
    void syncHomoeopathyRegister();
  }
}
